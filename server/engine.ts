import {
  BOARD_STAND_POINTS,
  CEO_SPAWN,
  DESK_SLOTS,
  FRONT_DOOR_SPAWN,
  HOUSE_BOUNDS,
  LOUNGE_WAYPOINTS,
} from "../shared/houseLayout";
import type {
  ActiveModel,
  AgentLogEntry,
  CommEvent,
  Employee,
  EscalationItem,
  ProviderId,
  ShoutEvent,
  StickyColor,
  TaskNote,
  TaskPriority,
  TaskStatus,
  Vec2,
  WorldSnapshot,
} from "../shared/types";
import type { ProviderConfigStore } from "./config";
import { runAgentTurn } from "./providers";
import type { WorkspaceStore } from "./workspace";

export interface EngineCallbacks {
  onSnapshot?: (snapshot: WorldSnapshot) => void;
  onShout?: (shout: ShoutEvent) => void;
  onToast?: (level: "info" | "warn" | "success", text: string) => void;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  priority?: TaskPriority;
  color?: StickyColor;
  assigneeId?: string | null;
}

export interface HireEmployeeInput {
  name: string;
  role: string;
  department?: Employee["department"];
  specialty?: string;
  managerId?: string;
  isManager?: boolean;
  provider?: ProviderId;
  model?: string;
  modelEntryId?: string;
  avatarColor?: string;
}

const AVATAR_PALETTE = ["#2f6f6d", "#c85a32", "#3e5c9a", "#7e4b8b", "#b5832b", "#3a7d5c", "#a3435b"];
const HAIR_PALETTE = ["#1f1c1a", "#4a3222", "#6e4d2e", "#2b2833", "#8a6842"];
const SKIN_PALETTE = ["#f0c9a8", "#d9a57e", "#b97f56", "#8d5838", "#f4d7be"];

function makeId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
}

function clampPos(pos: Vec2): Vec2 {
  return {
    x: Math.max(HOUSE_BOUNDS.minX + 1.1, Math.min(HOUSE_BOUNDS.maxX - 1.1, pos.x)),
    z: Math.max(HOUSE_BOUNDS.minZ + 1.1, Math.min(HOUSE_BOUNDS.maxZ - 1.1, pos.z)),
  };
}

function yawFromTo(from: Vec2, to: Vec2): number {
  return Math.atan2(from.x - to.x, from.z - to.z);
}

export class HouseEngine {
  private employees = new Map<string, Employee>();
  private tasks = new Map<string, TaskNote>();
  private escalations = new Map<string, EscalationItem>();
  private taskContext = new Map<string, string[]>();
  private comms: CommEvent[] = [];
  private lastShout: ShoutEvent | null = null;
  private ceoPose: { x: number; z: number; yaw: number } = { ...CEO_SPAWN };
  private busyEmployees = new Set<string>();
  private disposed = false;
  private stepDelayMs: number;
  private callbacks: EngineCallbacks;

  constructor(
    private configStore: ProviderConfigStore,
    private workspace: WorkspaceStore,
    opts?: { stepDelayMs?: number; seedInitialWorld?: boolean; callbacks?: EngineCallbacks }
  ) {
    this.stepDelayMs = opts?.stepDelayMs ?? 1900;
    this.callbacks = opts?.callbacks ?? {};
    if (opts?.seedInitialWorld !== false) {
      this.seedTeamAndBoard();
    }
  }

  dispose() {
    this.disposed = true;
  }

  setCallbacks(callbacks: EngineCallbacks) {
    this.callbacks = callbacks;
  }

  updateCeoPose(pose: { x: number; z: number; yaw: number }) {
    this.ceoPose = pose;
  }

  getCeoPose() {
    return this.ceoPose;
  }

  getSnapshot(): WorldSnapshot {
    return {
      employees: Array.from(this.employees.values()),
      tasks: Array.from(this.tasks.values()).sort((a, b) => a.createdAt - b.createdAt),
      escalations: Array.from(this.escalations.values()).sort((a, b) => b.createdAt - a.createdAt),
      comms: this.comms.slice(-40),
      models: this.configStore.listModels(),
      providers: this.configStore.getPublic(),
      lastShout: this.lastShout,
      serverTime: Date.now(),
    };
  }

  addModelToTable(input: Omit<ActiveModel, "id"> & { id?: string }): ActiveModel {
    const added = this.configStore.addModel(input);
    this.emitToast("success", `Added ${added.label} (${added.modelId}) to the Model Table`);
    this.emitSnapshot();
    return added;
  }

  removeModelFromTable(modelId: string): boolean {
    const target = this.configStore.getModel(modelId);
    const ok = this.configStore.removeModel(modelId);
    if (!ok) return false;

    const remaining = this.configStore.listModels();
    const fallback = remaining[0];
    for (const emp of this.employees.values()) {
      if (emp.modelEntryId === modelId) {
        emp.modelEntryId = fallback?.id;
        emp.provider = fallback ? fallback.provider : "auto";
        emp.model = fallback ? fallback.modelId : undefined;
        this.addLog(
          emp,
          "action",
          fallback
            ? `Switched model to ${fallback.label} after ${target?.label ?? modelId} was removed from the table.`
            : `Model ${target?.label ?? modelId} removed from table; falling back to auto.`
        );
      }
    }

    this.emitToast("info", `Removed ${target?.label ?? modelId} from the Model Table`);
    this.emitSnapshot();
    return true;
  }

  private emitSnapshot() {
    this.callbacks.onSnapshot?.(this.getSnapshot());
  }

  private emitToast(level: "info" | "warn" | "success", text: string) {
    this.callbacks.onToast?.(level, text);
  }

  private async pause(multiplier = 1): Promise<void> {
    if (this.stepDelayMs <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, Math.round(this.stepDelayMs * multiplier)));
  }

  private addLog(emp: Employee, kind: AgentLogEntry["kind"], text: string, meta?: string) {
    emp.logs.push({
      id: makeId("log"),
      timestamp: Date.now(),
      kind,
      text,
      meta,
    });
    if (emp.logs.length > 60) {
      emp.logs.splice(0, emp.logs.length - 60);
    }
  }

  private setSpeech(emp: Employee, text: string, durationMs = 7500) {
    emp.speechBubble = text.slice(0, 150);
    emp.speechExpiresAt = Date.now() + durationMs;
  }

  private recordComm(
    fromId: string,
    fromName: string,
    toId: string,
    toName: string,
    kind: CommEvent["kind"],
    message: string
  ) {
    this.comms.push({
      id: makeId("comm"),
      timestamp: Date.now(),
      fromId,
      fromName,
      toId,
      toName,
      kind,
      message,
    });
    if (this.comms.length > 80) {
      this.comms.splice(0, this.comms.length - 80);
    }
  }

  private getDeskSlot(deskIndex: number) {
    return DESK_SLOTS[deskIndex % DESK_SLOTS.length];
  }

  private getManagerName(managerId: string): string {
    if (managerId === "ceo") return "CEO (You)";
    return this.employees.get(managerId)?.name ?? "CEO (You)";
  }

  private buildColleaguesList(empId: string) {
    return Array.from(this.employees.values())
      .filter((e) => e.id !== empId)
      .map((e) => ({
        id: e.id,
        name: e.name,
        role: e.role,
        department: e.department,
        isManager: e.isManager,
      }));
  }

  private nextFreeDeskIndex(): number {
    const used = new Set(Array.from(this.employees.values()).map((e) => e.deskIndex));
    for (let i = 0; i < DESK_SLOTS.length; i++) {
      if (!used.has(i)) return i;
    }
    return this.employees.size % DESK_SLOTS.length;
  }

  private seedTeamAndBoard() {
    const initialTeam: Array<Omit<Employee, "logs" | "artifacts" | "speechBubble" | "speechExpiresAt" | "attentionBeacon" | "talkingToId" | "currentTaskId" | "activity" | "targetPos" | "targetFacing">> = [
      {
        id: "maya",
        name: "Maya Chen",
        role: "VP of Engineering",
        department: "engineering",
        specialty: "Technical strategy, triage, architecture reviews, managing Alex and Devon.",
        managerId: "ceo",
        isManager: true,
        provider: "verda",
        model: "kimi-k3-1-pro",
        modelEntryId: "model_kimi",
        avatarColor: "#2f6f6d",
        hairColor: "#1d1a1a",
        skinTone: "#f0c9a8",
        deskIndex: 0,
      },
      {
        id: "alex",
        name: "Alex Rivera",
        role: "Senior Frontend Engineer",
        department: "engineering",
        specialty: "React, 3D UI, design systems, interactive prototypes, landing pages.",
        managerId: "maya",
        isManager: false,
        provider: "codex",
        model: "default",
        modelEntryId: "model_chatgpt",
        avatarColor: "#c85a32",
        hairColor: "#3b2619",
        skinTone: "#d9a57e",
        deskIndex: 1,
      },
      {
        id: "devon",
        name: "Devon Park",
        role: "Backend & Systems Engineer",
        department: "engineering",
        specialty: "APIs, real-time WebSockets, auth, billing pipelines, infrastructure.",
        managerId: "maya",
        isManager: false,
        provider: "verda",
        model: "kimi-k3-1-pro",
        modelEntryId: "model_kimi",
        avatarColor: "#3e5c9a",
        hairColor: "#1f1d24",
        skinTone: "#f2cfb3",
        deskIndex: 2,
      },
      {
        id: "sora",
        name: "Sora Patel",
        role: "Product & Growth Lead",
        department: "product",
        specialty: "Product specs, pricing, positioning, launch strategy, user research.",
        managerId: "ceo",
        isManager: true,
        provider: "codex",
        model: "default",
        modelEntryId: "model_chatgpt",
        avatarColor: "#8b4a6c",
        hairColor: "#1c1817",
        skinTone: "#b97f56",
        deskIndex: 4,
      },
    ];

    for (const member of initialTeam) {
      const slot = this.getDeskSlot(member.deskIndex);
      const emp: Employee = {
        ...member,
        activity: "idle",
        currentTaskId: null,
        targetPos: { ...slot.seatPos },
        targetFacing: slot.facingYaw,
        talkingToId: null,
        speechBubble: null,
        speechExpiresAt: 0,
        attentionBeacon: false,
        logs: [],
        artifacts: [],
      };
      this.addLog(emp, "action", `${emp.name} arrived at ${slot.label} and booted workstation.`);
      this.employees.set(emp.id, emp);
    }

    // Seed two starter Post-it notes so the office comes alive right after launch
    const now = Date.now();
    const starterTasks: TaskNote[] = [
      {
        id: "task_pricing",
        title: "Ship v1 pricing page & tier matrix",
        description: "Need pricing tiers for launch — align on billing model before coding.",
        status: "todo",
        priority: "high",
        color: "pink",
        assigneeId: "alex",
        createdBy: "ceo",
        createdAt: now - 2000,
        updatedAt: now - 2000,
        outputSummary: "",
        artifactFiles: [],
        blockedReason: null,
        escalationId: null,
      },
      {
        id: "task_telemetry",
        title: "Build live agent telemetry API",
        description: "Expose JSON health & latency stats for all active Verda/Codex/Eve workers with unit tests.",
        status: "todo",
        priority: "medium",
        color: "cyan",
        assigneeId: null,
        createdBy: "ceo",
        createdAt: now - 1000,
        updatedAt: now - 1000,
        outputSummary: "",
        artifactFiles: [],
        blockedReason: null,
        escalationId: null,
      },
    ];

    for (const task of starterTasks) {
      this.tasks.set(task.id, task);
      this.taskContext.set(task.id, []);
    }

    // Gently kick off starter notes after the client connects (only when stepDelayMs > 0)
    if (this.stepDelayMs > 0) {
      setTimeout(() => {
        if (!this.disposed) void this.dispatchTask("task_telemetry");
      }, 2400);
      setTimeout(() => {
        if (!this.disposed) void this.dispatchTask("task_pricing");
      }, 4800);
    }
  }

  hireEmployee(input: HireEmployeeInput): Employee {
    const id = makeId("emp");
    const deskIndex = this.nextFreeDeskIndex();
    const slot = this.getDeskSlot(deskIndex);
    const idx = this.employees.size;
    const managerId =
      input.managerId && (input.managerId === "ceo" || this.employees.has(input.managerId))
        ? input.managerId
        : "ceo";

    const selectedModel = this.configStore.getModel(input.modelEntryId) ?? this.configStore.listModels()[0];
    const emp: Employee = {
      id,
      name: input.name.trim(),
      role: input.role.trim(),
      department: input.department ?? "engineering",
      specialty: input.specialty?.trim() || `${input.role} execution and collaboration.`,
      managerId,
      isManager: Boolean(input.isManager),
      provider: input.provider && input.provider !== "auto" ? input.provider : selectedModel?.provider ?? "auto",
      model: input.model?.trim() || selectedModel?.modelId || undefined,
      modelEntryId: input.modelEntryId ?? selectedModel?.id,
      avatarColor: input.avatarColor || AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
      hairColor: HAIR_PALETTE[idx % HAIR_PALETTE.length],
      skinTone: SKIN_PALETTE[idx % SKIN_PALETTE.length],
      deskIndex,
      activity: "walking_to_desk",
      currentTaskId: null,
      targetPos: { ...FRONT_DOOR_SPAWN },
      targetFacing: 0,
      talkingToId: null,
      speechBubble: `Hey everyone! ${input.name.trim()} joining as ${input.role.trim()}!`,
      speechExpiresAt: Date.now() + 6500,
      attentionBeacon: false,
      logs: [],
      artifacts: [],
    };

    this.addLog(emp, "action", `Hired by CEO. Reports to ${this.getManagerName(managerId)}. Heading to ${slot.label}.`);
    this.employees.set(emp.id, emp);
    this.recordComm("ceo", "CEO", emp.id, emp.name, "directive", `Hired ${emp.name} (${emp.role})`);
    this.emitToast("success", `${emp.name} walked through the front door!`);
    this.emitSnapshot();

    // Walk from front door to desk shortly after spawning
    setTimeout(() => {
      if (this.disposed) return;
      const current = this.employees.get(emp.id);
      if (!current) return;
      current.targetPos = { ...slot.seatPos };
      current.targetFacing = slot.facingYaw;
      this.emitSnapshot();
      setTimeout(() => {
        if (this.disposed) return;
        const settled = this.employees.get(emp.id);
        if (settled && settled.activity === "walking_to_desk" && !settled.currentTaskId) {
          settled.activity = "idle";
          this.emitSnapshot();
        }
      }, Math.max(400, this.stepDelayMs * 1.4));
    }, Math.min(450, Math.max(50, this.stepDelayMs * 0.3)));

    return emp;
  }

  updateEmployee(
    employeeId: string,
    patch: Partial<Pick<Employee, "provider" | "model" | "modelEntryId" | "managerId" | "isManager" | "specialty">> & {
      paused?: boolean;
    }
  ): Employee | null {
    const emp = this.employees.get(employeeId);
    if (!emp) return null;

    if (patch.modelEntryId !== undefined) {
      const entry = this.configStore.getModel(patch.modelEntryId);
      if (entry) {
        emp.modelEntryId = entry.id;
        emp.provider = entry.provider;
        emp.model = entry.modelId;
      } else if (!patch.modelEntryId) {
        emp.modelEntryId = undefined;
      }
    }
    if (patch.provider) emp.provider = patch.provider;
    if (patch.model !== undefined) emp.model = patch.model?.trim() || undefined;
    if (patch.managerId && patch.managerId !== emp.id && (patch.managerId === "ceo" || this.employees.has(patch.managerId))) {
      emp.managerId = patch.managerId;
    }
    if (typeof patch.isManager === "boolean") emp.isManager = patch.isManager;
    if (typeof patch.specialty === "string") emp.specialty = patch.specialty;
    if (typeof patch.paused === "boolean") {
      emp.activity = patch.paused ? "paused" : "idle";
      this.addLog(emp, "action", patch.paused ? "Paused by CEO." : "Resumed by CEO.");
    }

    this.emitSnapshot();
    return emp;
  }

  createTask(input: CreateTaskInput): TaskNote {
    const now = Date.now();
    const task: TaskNote = {
      id: makeId("task"),
      title: input.title.trim(),
      description: (input.description ?? "").trim(),
      status: "todo",
      priority: input.priority ?? "medium",
      color: input.color ?? "yellow",
      assigneeId: input.assigneeId && this.employees.has(input.assigneeId) ? input.assigneeId : null,
      createdBy: "ceo",
      createdAt: now,
      updatedAt: now,
      outputSummary: "",
      artifactFiles: [],
      blockedReason: null,
      escalationId: null,
    };

    this.tasks.set(task.id, task);
    this.taskContext.set(task.id, []);
    const assigneeName = task.assigneeId ? this.employees.get(task.assigneeId)?.name ?? "Team" : "Management Chain";
    this.recordComm("ceo", "CEO", task.assigneeId ?? "all", assigneeName, "board", `Pinned Post-it: "${task.title}"`);
    this.emitToast("info", `Post-it pinned: "${task.title}"`);
    this.emitSnapshot();

    void this.dispatchTask(task.id);
    return task;
  }

  updateTask(
    taskId: string,
    patch: Partial<Pick<TaskNote, "title" | "description" | "status" | "priority" | "color" | "assigneeId" | "outputSummary">>
  ): TaskNote | null {
    const task = this.tasks.get(taskId);
    if (!task) return null;

    const prevStatus = task.status;
    const prevAssignee = task.assigneeId;

    if (typeof patch.title === "string" && patch.title.trim()) task.title = patch.title.trim();
    if (typeof patch.description === "string") task.description = patch.description;
    if (patch.status) task.status = patch.status;
    if (patch.priority) task.priority = patch.priority;
    if (patch.color) task.color = patch.color;
    if (patch.assigneeId !== undefined) {
      task.assigneeId = patch.assigneeId && this.employees.has(patch.assigneeId) ? patch.assigneeId : null;
    }
    if (typeof patch.outputSummary === "string") task.outputSummary = patch.outputSummary;
    task.updatedAt = Date.now();
    this.emitSnapshot();

    if ((task.status === "todo" && prevStatus !== "todo") || (task.status === "todo" && task.assigneeId !== prevAssignee)) {
      void this.dispatchTask(task.id);
    }

    return task;
  }

  deleteTask(taskId: string): boolean {
    const existed = this.tasks.delete(taskId);
    if (existed) {
      for (const emp of this.employees.values()) {
        if (emp.currentTaskId === taskId) {
          emp.currentTaskId = null;
          emp.attentionBeacon = false;
          if (emp.activity !== "paused") emp.activity = "idle";
        }
      }
      this.emitSnapshot();
    }
    return existed;
  }

  private pickTriageManager(task: TaskNote): Employee | null {
    const text = `${task.title} ${task.description}`.toLowerCase();
    const managers = Array.from(this.employees.values()).filter(
      (e) => e.isManager && e.activity !== "paused"
    );
    if (managers.length === 0) {
      return Array.from(this.employees.values()).find((e) => e.activity !== "paused") ?? null;
    }
    if (/(pricing|launch|copy|growth|marketing|spec|pitch|customer|roadmap)/.test(text)) {
      const productMgr = managers.find((m) => m.department === "product" || m.department === "growth");
      if (productMgr) return productMgr;
    }
    return managers.find((m) => m.department === "engineering") ?? managers[0];
  }

  async dispatchTask(taskId: string): Promise<void> {
    if (this.disposed) return;
    const task = this.tasks.get(taskId);
    if (!task || task.status !== "todo") return;

    // 1. If unassigned, have a manager walk to the Kanban board and triage/delegate it
    if (!task.assigneeId) {
      const manager = this.pickTriageManager(task);
      if (!manager) return;

      const boardSpot = BOARD_STAND_POINTS[manager.deskIndex % BOARD_STAND_POINTS.length];
      manager.activity = "walking_to_board";
      manager.targetPos = { ...boardSpot };
      manager.targetFacing = 0; // face North toward board
      this.setSpeech(manager, `Checking the board: "${task.title}"`);
      this.addLog(manager, "action", `Walked to Kanban board to triage "${task.title}".`);
      this.emitSnapshot();

      await this.pause(1.1);
      if (this.disposed || !this.tasks.has(taskId)) return;

      const { result, fallbackError } = await runAgentTurn(
        {
          employee: manager,
          managerName: this.getManagerName(manager.managerId),
          colleagues: this.buildColleaguesList(manager.id),
          task,
          trigger: { kind: "triage_task", task },
        },
        this.configStore
      );

      if (fallbackError) this.addLog(manager, "error", fallbackError);
      if (result.eveSession) {
        manager.eveSessionId = result.eveSession.sessionId;
        manager.eveContinuationToken = result.eveSession.continuationToken;
      }
      this.addLog(manager, "thought", result.thought, result.providerUsed);

      let chosenId = manager.id;
      if (result.action.type === "delegate" && this.employees.has(result.action.assigneeId)) {
        chosenId = result.action.assigneeId;
      }

      task.assigneeId = chosenId;
      task.updatedAt = Date.now();

      const assignee = this.employees.get(chosenId)!;
      if (assignee.id !== manager.id) {
        const assigneeSlot = this.getDeskSlot(assignee.deskIndex);
        manager.activity = "walking_to_peer";
        manager.talkingToId = assignee.id;
        manager.targetPos = { ...assigneeSlot.standPos };
        manager.targetFacing = yawFromTo(assigneeSlot.standPos, assigneeSlot.seatPos);
        this.setSpeech(manager, result.speech);
        this.recordComm(manager.id, manager.name, assignee.id, assignee.name, "directive", result.speech);
        this.emitSnapshot();

        await this.pause(1.0);
        if (this.disposed) return;

        // Manager returns to own desk
        const mgrSlot = this.getDeskSlot(manager.deskIndex);
        manager.talkingToId = null;
        manager.activity = "walking_to_desk";
        manager.targetPos = { ...mgrSlot.seatPos };
        manager.targetFacing = mgrSlot.facingYaw;
        this.emitSnapshot();
        setTimeout(() => {
          if (!this.disposed && manager.activity === "walking_to_desk" && !manager.currentTaskId) {
            manager.activity = "idle";
            this.emitSnapshot();
          }
        }, Math.max(200, this.stepDelayMs));
      } else {
        this.setSpeech(manager, result.speech);
      }
    }

    if (!task.assigneeId) return;
    await this.executeTaskStep(task.assigneeId, task.id, 0);
  }

  async executeTaskStep(employeeId: string, taskId: string, stepIndex: number): Promise<void> {
    if (this.disposed) return;
    const emp = this.employees.get(employeeId);
    const task = this.tasks.get(taskId);
    if (!emp || !task || emp.activity === "paused" || task.status === "done") return;

    // Wait briefly if this employee is currently mid-step on another task
    if (this.busyEmployees.has(employeeId)) {
      setTimeout(() => {
        if (!this.disposed) void this.executeTaskStep(employeeId, taskId, stepIndex);
      }, Math.max(150, this.stepDelayMs));
      return;
    }

    this.busyEmployees.add(employeeId);
    try {
      emp.currentTaskId = task.id;
      const empSlot = this.getDeskSlot(emp.deskIndex);

      // Step 0: walk to Kanban board to claim the Post-it and move it to IN PROGRESS
      if (stepIndex === 0 && task.status === "todo") {
        const boardSpot = BOARD_STAND_POINTS[emp.deskIndex % BOARD_STAND_POINTS.length];
        emp.activity = "walking_to_board";
        emp.targetPos = { ...boardSpot };
        emp.targetFacing = 0;
        this.setSpeech(emp, `Picking up "${task.title}" from the board!`);
        this.addLog(emp, "action", `Walked to Kanban board to pick up "${task.title}".`);
        this.emitSnapshot();

        await this.pause(1.0);
        if (this.disposed || !this.tasks.has(taskId)) return;

        task.status = "in_progress";
        task.updatedAt = Date.now();
        this.emitSnapshot();
      }

      // Walk to workstation desk to think and run the agent turn
      emp.activity = "walking_to_desk";
      emp.targetPos = { ...empSlot.seatPos };
      emp.targetFacing = empSlot.facingYaw;
      this.emitSnapshot();

      await this.pause(0.8);
      if (this.disposed || !this.tasks.has(taskId)) return;

      emp.activity = "working";
      this.addLog(emp, "action", `Working on "${task.title}" (step ${stepIndex + 1})...`);
      this.emitSnapshot();

      const priorContext = (this.taskContext.get(task.id) ?? []).join("\n");
      const { result, fallbackError } = await runAgentTurn(
        {
          employee: emp,
          managerName: this.getManagerName(emp.managerId),
          colleagues: this.buildColleaguesList(emp.id),
          task,
          trigger: { kind: "work_task", task, stepIndex, priorContext },
        },
        this.configStore
      );

      if (fallbackError) this.addLog(emp, "error", fallbackError);
      if (result.eveSession) {
        emp.eveSessionId = result.eveSession.sessionId;
        emp.eveContinuationToken = result.eveSession.continuationToken;
      }
      this.addLog(emp, "thought", result.thought, result.providerUsed);

      // Action 1: Walk over and talk to a colleague
      if (result.action.type === "ask_colleague") {
        const peer = this.employees.get(result.action.colleagueId);
        if (peer && peer.id !== emp.id) {
          const peerSlot = this.getDeskSlot(peer.deskIndex);
          emp.activity = "walking_to_peer";
          emp.talkingToId = peer.id;
          emp.targetPos = { ...peerSlot.standPos };
          emp.targetFacing = yawFromTo(peerSlot.standPos, peerSlot.seatPos);
          this.setSpeech(emp, result.speech);
          this.addLog(emp, "speech", `Asked ${peer.name}: "${result.action.question}"`);
          this.recordComm(emp.id, emp.name, peer.id, peer.name, "peer", result.action.question);
          this.emitSnapshot();

          await this.pause(1.1);
          if (this.disposed) return;

          // Peer turns to answer
          const prevPeerActivity = peer.activity;
          peer.talkingToId = emp.id;
          peer.activity = "talking";
          peer.targetFacing = yawFromTo(peer.targetPos, emp.targetPos);

          const peerTurn = await runAgentTurn(
            {
              employee: peer,
              managerName: this.getManagerName(peer.managerId),
              colleagues: this.buildColleaguesList(peer.id),
              task,
              trigger: { kind: "peer_question", from: emp, question: result.action.question, task },
            },
            this.configStore
          );

          this.setSpeech(peer, peerTurn.result.speech);
          this.addLog(peer, "speech", `Replied to ${emp.name}: "${peerTurn.result.speech}"`, peerTurn.result.providerUsed);
          this.recordComm(peer.id, peer.name, emp.id, emp.name, "peer", peerTurn.result.speech);
          const ctxArr = this.taskContext.get(task.id) ?? [];
          ctxArr.push(`PEER INPUT (${peer.name}): ${peerTurn.result.speech}`);
          this.taskContext.set(task.id, ctxArr);
          this.emitSnapshot();

          await this.pause(1.1);
          if (this.disposed) return;

          peer.talkingToId = null;
          peer.activity = prevPeerActivity === "talking" ? "idle" : prevPeerActivity;
          emp.talkingToId = null;
          this.busyEmployees.delete(employeeId);
          await this.executeTaskStep(employeeId, taskId, stepIndex + 1);
          return;
        }
      }

      // Action 2: Escalate up the management chain
      if (result.action.type === "escalate") {
        this.setSpeech(emp, result.speech);
        this.addLog(emp, "escalation", `Escalated "${task.title}": ${result.action.question}`);
        this.emitSnapshot();
        this.busyEmployees.delete(employeeId);
        await this.escalateUpChain(emp, task, result.action.question, result.action.context, result.action.options);
        return;
      }

      // Action 3: Write real artifact file into workspace/
      if (result.action.type === "write_artifact") {
        const savedRel = this.workspace.writeArtifact(result.action.filename, result.action.content);
        if (!emp.artifacts.includes(savedRel)) emp.artifacts.push(savedRel);
        if (!task.artifactFiles.includes(savedRel)) task.artifactFiles.push(savedRel);
        task.outputSummary = result.action.summary;
        task.updatedAt = Date.now();
        this.addLog(emp, "artifact", `Wrote workspace/${savedRel} — ${result.action.summary}`, result.providerUsed);
        this.setSpeech(emp, result.speech);
        this.emitSnapshot();

        if (result.action.completeTask || stepIndex >= 2) {
          await this.finishTaskAtBoard(emp, task);
          return;
        }

        this.busyEmployees.delete(employeeId);
        await this.pause(0.9);
        await this.executeTaskStep(employeeId, taskId, stepIndex + 1);
        return;
      }

      // Action 4: Acknowledge / progress
      this.setSpeech(emp, result.speech);
      this.addLog(emp, "action", result.action.type === "acknowledge" ? result.action.summary : result.speech);
      if (stepIndex >= 2) {
        const fallbackFile = `${emp.id}/${task.id}.md`;
        const savedRel = this.workspace.writeArtifact(
          fallbackFile,
          `# ${task.title}\n\nOwner: ${emp.name}\n\nSummary:\n${result.speech}\n`
        );
        if (!emp.artifacts.includes(savedRel)) emp.artifacts.push(savedRel);
        if (!task.artifactFiles.includes(savedRel)) task.artifactFiles.push(savedRel);
        task.outputSummary = result.speech;
        await this.finishTaskAtBoard(emp, task);
      } else {
        this.busyEmployees.delete(employeeId);
        await this.pause(0.9);
        await this.executeTaskStep(employeeId, taskId, stepIndex + 1);
      }
    } finally {
      this.busyEmployees.delete(employeeId);
    }
  }

  private async finishTaskAtBoard(emp: Employee, task: TaskNote) {
    const boardSpot = BOARD_STAND_POINTS[emp.deskIndex % BOARD_STAND_POINTS.length];
    emp.activity = "walking_to_board";
    emp.targetPos = { ...boardSpot };
    emp.targetFacing = 0;
    this.emitSnapshot();

    await this.pause(1.0);
    if (this.disposed) return;

    task.status = "done";
    task.blockedReason = null;
    task.escalationId = null;
    task.updatedAt = Date.now();
    this.recordComm(emp.id, emp.name, "ceo", "CEO", "board", `Moved "${task.title}" to DONE`);
    this.emitToast("success", `${emp.name} completed "${task.title}"!`);
    this.emitSnapshot();

    // Walk back to desk & idle
    const slot = this.getDeskSlot(emp.deskIndex);
    emp.currentTaskId = null;
    emp.activity = "walking_to_desk";
    emp.targetPos = { ...slot.seatPos };
    emp.targetFacing = slot.facingYaw;
    this.emitSnapshot();

    await this.pause(0.8);
    if (!this.disposed && emp.activity === "walking_to_desk" && !emp.currentTaskId) {
      emp.activity = "idle";
      this.emitSnapshot();
    }
  }

  private async escalateUpChain(
    origin: Employee,
    task: TaskNote,
    initialQuestion: string,
    initialContext: string,
    initialOptions: string[]
  ) {
    const chainNames: string[] = [origin.name];
    let currentEmp: Employee = origin;
    let question = initialQuestion;
    let context = initialContext;
    let options = initialOptions;

    task.status = "blocked";
    task.blockedReason = question;
    task.updatedAt = Date.now();
    origin.activity = "waiting_for_decision";
    this.emitSnapshot();

    // Walk upward through managers until either a manager resolves it OR we reach the CEO
    let safety = 0;
    while (currentEmp.managerId !== "ceo" && safety < 6) {
      safety++;
      const manager = this.employees.get(currentEmp.managerId);
      if (!manager || manager.activity === "paused") break;

      chainNames.push(manager.name);
      const mgrSlot = this.getDeskSlot(manager.deskIndex);
      currentEmp.activity = "walking_to_peer";
      currentEmp.talkingToId = manager.id;
      currentEmp.targetPos = { ...mgrSlot.standPos };
      currentEmp.targetFacing = yawFromTo(mgrSlot.standPos, mgrSlot.seatPos);
      this.recordComm(currentEmp.id, currentEmp.name, manager.id, manager.name, "escalation", question);
      this.emitSnapshot();

      await this.pause(1.1);
      if (this.disposed) return;

      manager.talkingToId = currentEmp.id;
      manager.activity = "talking";
      manager.targetFacing = yawFromTo(manager.targetPos, currentEmp.targetPos);

      const mgrReview = await runAgentTurn(
        {
          employee: manager,
          managerName: this.getManagerName(manager.managerId),
          colleagues: this.buildColleaguesList(manager.id),
          task,
          trigger: {
            kind: "manager_review_escalation",
            origin,
            question,
            context,
            task,
          },
        },
        this.configStore
      );

      this.addLog(manager, "thought", mgrReview.result.thought, mgrReview.result.providerUsed);
      this.setSpeech(manager, mgrReview.result.speech);
      this.emitSnapshot();

      await this.pause(1.0);
      if (this.disposed) return;

      // Return junior/IC to desk while manager handles it
      const currSlot = this.getDeskSlot(currentEmp.deskIndex);
      currentEmp.talkingToId = null;
      currentEmp.targetPos = { ...currSlot.seatPos };
      currentEmp.targetFacing = currSlot.facingYaw;
      currentEmp.activity = "waiting_for_decision";
      manager.talkingToId = null;

      if (mgrReview.result.action.type === "resolve_escalation") {
        const decision = mgrReview.result.action.decision;
        this.recordComm(manager.id, manager.name, origin.id, origin.name, "directive", decision);
        this.addLog(manager, "action", `Resolved escalation from ${origin.name}: ${decision}`);
        const ctxArr = this.taskContext.get(task.id) ?? [];
        ctxArr.push(`MANAGER DECISION (${manager.name}): ${decision}`);
        this.taskContext.set(task.id, ctxArr);
        task.status = "in_progress";
        task.blockedReason = null;
        manager.activity = "idle";
        this.emitSnapshot();
        await this.executeTaskStep(origin.id, task.id, 2);
        return;
      }

      if (mgrReview.result.action.type === "escalate") {
        question = mgrReview.result.action.question;
        context = mgrReview.result.action.context;
        options = mgrReview.result.action.options;
      }

      currentEmp = manager;
    }

    // Reached the CEO! The top manager (or direct report) walks over to the CEO with an attention beacon
    chainNames.push("CEO");
    const escId = makeId("esc");
    const escalation: EscalationItem = {
      id: escId,
      taskId: task.id,
      fromEmployeeId: currentEmp.id,
      originEmployeeId: origin.id,
      chain: chainNames,
      question,
      context,
      options,
      status: "pending",
      createdAt: Date.now(),
    };

    this.escalations.set(escId, escalation);
    task.escalationId = escId;
    task.blockedReason = question;
    task.updatedAt = Date.now();

    // Stand ~2.1m in front of the CEO's current pose
    const approachPos = clampPos({
      x: this.ceoPose.x - Math.sin(this.ceoPose.yaw) * 2.1,
      z: this.ceoPose.z - Math.cos(this.ceoPose.yaw) * 2.1,
    });

    currentEmp.activity = "walking_to_ceo";
    currentEmp.talkingToId = "ceo";
    currentEmp.attentionBeacon = true;
    currentEmp.targetPos = approachPos;
    currentEmp.targetFacing = yawFromTo(approachPos, this.ceoPose);
    this.setSpeech(currentEmp, `Boss! Need your decision on "${task.title}"`, 20_000);
    this.addLog(currentEmp, "escalation", `Escalated to CEO: ${question}`);
    this.recordComm(currentEmp.id, currentEmp.name, "ceo", "CEO", "escalation", question);
    this.emitToast("warn", `${currentEmp.name} escalated a decision to you: "${task.title}"`);
    this.emitSnapshot();
  }

  async resolveEscalation(escalationId: string, resolution: string): Promise<EscalationItem | null> {
    const esc = this.escalations.get(escalationId);
    if (!esc || esc.status === "resolved") return null;

    esc.status = "resolved";
    esc.resolution = resolution.trim();
    esc.resolvedAt = Date.now();

    const messenger = this.employees.get(esc.fromEmployeeId);
    const origin = this.employees.get(esc.originEmployeeId);
    const task = this.tasks.get(esc.taskId);

    this.recordComm("ceo", "CEO", esc.fromEmployeeId, messenger?.name ?? "Team", "directive", esc.resolution);

    if (messenger) {
      messenger.attentionBeacon = false;
      messenger.talkingToId = null;
      this.setSpeech(messenger, `Got it boss — "${esc.resolution.slice(0, 60)}"! Passing it down.`);
      this.addLog(messenger, "directive", `CEO decided: ${esc.resolution}`);
    }

    if (task) {
      const ctxArr = this.taskContext.get(task.id) ?? [];
      ctxArr.push(`CEO DECISION: ${esc.resolution}`);
      this.taskContext.set(task.id, ctxArr);
      task.status = "in_progress";
      task.blockedReason = null;
      task.escalationId = null;
      task.updatedAt = Date.now();
    }

    this.emitToast("success", `Decision sent down the chain: "${esc.resolution.slice(0, 48)}"`);
    this.emitSnapshot();

    // If a manager brought it up, manager walks back to the origin IC to relay it
    if (messenger && origin && messenger.id !== origin.id) {
      const originSlot = this.getDeskSlot(origin.deskIndex);
      messenger.activity = "walking_to_peer";
      messenger.talkingToId = origin.id;
      messenger.targetPos = { ...originSlot.standPos };
      messenger.targetFacing = yawFromTo(originSlot.standPos, originSlot.seatPos);
      this.emitSnapshot();

      await this.pause(0.9);
      if (this.disposed) return esc;

      this.recordComm(messenger.id, messenger.name, origin.id, origin.name, "directive", `CEO call: ${esc.resolution}`);
      this.addLog(origin, "directive", `Received CEO decision via ${messenger.name}: ${esc.resolution}`);
      const mgrSlot = this.getDeskSlot(messenger.deskIndex);
      messenger.talkingToId = null;
      messenger.activity = "walking_to_desk";
      messenger.targetPos = { ...mgrSlot.seatPos };
      messenger.targetFacing = mgrSlot.facingYaw;
      this.emitSnapshot();
      setTimeout(() => {
        if (!this.disposed && messenger.activity === "walking_to_desk" && !messenger.currentTaskId) {
          messenger.activity = "idle";
          this.emitSnapshot();
        }
      }, Math.max(200, this.stepDelayMs));
    } else if (messenger) {
      const slot = this.getDeskSlot(messenger.deskIndex);
      messenger.activity = "walking_to_desk";
      messenger.targetPos = { ...slot.seatPos };
      messenger.targetFacing = slot.facingYaw;
    }

    if (origin && task) {
      void this.executeTaskStep(origin.id, task.id, 2);
    }

    return esc;
  }

  async steerEmployee(
    employeeId: string,
    message: string,
    mode: "direct" | "proximity" | "shout" = "direct"
  ): Promise<{ employee: Employee; reply: string } | null> {
    const emp = this.employees.get(employeeId);
    if (!emp) return null;

    const clean = message.trim();
    if (!clean) return null;

    // If this employee is currently waiting on a CEO escalation, treat direct/proximity CEO speech as resolving it!
    const pendingEsc = Array.from(this.escalations.values()).find(
      (e) => e.status === "pending" && (e.fromEmployeeId === emp.id || e.originEmployeeId === emp.id)
    );
    if (pendingEsc && mode !== "shout") {
      await this.resolveEscalation(pendingEsc.id, clean);
      return {
        employee: emp,
        reply: emp.speechBubble || `Got it — executing "${clean}"!`,
      };
    }

    this.addLog(emp, "directive", `CEO (${mode}): ${clean}`);
    this.recordComm("ceo", "CEO", emp.id, emp.name, mode === "shout" ? "shout" : mode === "proximity" ? "proximity" : "directive", clean);

    const activeTask = emp.currentTaskId ? this.tasks.get(emp.currentTaskId) : undefined;
    if (activeTask) {
      const arr = this.taskContext.get(activeTask.id) ?? [];
      arr.push(`CEO STEERING: ${clean}`);
      this.taskContext.set(activeTask.id, arr);
    }

    // Turn employee to face CEO
    emp.targetFacing = yawFromTo(emp.targetPos, this.ceoPose);

    const { result, fallbackError } = await runAgentTurn(
      {
        employee: emp,
        managerName: this.getManagerName(emp.managerId),
        colleagues: this.buildColleaguesList(emp.id),
        task: activeTask,
        trigger: { kind: "ceo_steer", message: clean, mode },
      },
      this.configStore
    );

    if (fallbackError) this.addLog(emp, "error", fallbackError);
    if (result.eveSession) {
      emp.eveSessionId = result.eveSession.sessionId;
      emp.eveContinuationToken = result.eveSession.continuationToken;
    }
    this.addLog(emp, "thought", result.thought, result.providerUsed);
    this.setSpeech(emp, result.speech, 8500);
    this.recordComm(emp.id, emp.name, "ceo", "CEO", mode === "proximity" ? "proximity" : "directive", result.speech);

    if (result.action.type === "write_artifact") {
      const savedRel = this.workspace.writeArtifact(result.action.filename, result.action.content);
      if (!emp.artifacts.includes(savedRel)) emp.artifacts.push(savedRel);
      if (activeTask) {
        if (!activeTask.artifactFiles.includes(savedRel)) activeTask.artifactFiles.push(savedRel);
        activeTask.outputSummary = result.action.summary;
      }
      this.addLog(emp, "artifact", `Wrote workspace/${savedRel}`, result.providerUsed);
    }

    this.emitSnapshot();
    return { employee: emp, reply: result.speech };
  }

  async handleCeoTalk(input: {
    message: string;
    mode: "shout" | "proximity";
    ceoPos?: Vec2;
    targetEmployeeId?: string;
  }): Promise<{ shout: ShoutEvent; replies: Array<{ employeeId: string; name: string; reply: string }> }> {
    const origin = input.ceoPos ?? { x: this.ceoPose.x, z: this.ceoPose.z };
    const clean = input.message.trim();

    let targets: Employee[] = [];
    if (input.mode === "shout") {
      targets = Array.from(this.employees.values()).filter((e) => e.activity !== "paused");
    } else if (input.targetEmployeeId && this.employees.has(input.targetEmployeeId)) {
      targets = [this.employees.get(input.targetEmployeeId)!];
    } else {
      // Find employees within 6.5m of CEO, closest first
      const nearby = Array.from(this.employees.values())
        .filter((e) => e.activity !== "paused")
        .map((e) => ({
          emp: e,
          dist: Math.hypot(e.targetPos.x - origin.x, e.targetPos.z - origin.z),
        }))
        .filter((item) => item.dist <= 6.5)
        .sort((a, b) => a.dist - b.dist);

      if (nearby.length > 0) {
        targets = [nearby[0].emp];
      }
    }

    const shout: ShoutEvent = {
      id: makeId("shout"),
      origin,
      message: clean,
      mode: input.mode,
      targetIds: targets.map((t) => t.id),
      timestamp: Date.now(),
    };
    this.lastShout = shout;
    this.callbacks.onShout?.(shout);

    if (input.mode === "shout") {
      this.recordComm("ceo", "CEO", "all", "Everyone", "shout", clean);
    }

    const replies: Array<{ employeeId: string; name: string; reply: string }> = [];
    await Promise.all(
      targets.map(async (target) => {
        const res = await this.steerEmployee(target.id, clean, input.mode);
        if (res) {
          replies.push({ employeeId: target.id, name: target.name, reply: res.reply });
        }
      })
    );

    // Subtle idle wander if everyone is idle? No, keep them responsive at their desks or waypoints.
    void LOUNGE_WAYPOINTS;
    this.emitSnapshot();
    return { shout, replies };
  }
}
