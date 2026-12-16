export type ProviderId = "auto" | "demo" | "verda" | "codex" | "openai" | "eve";
export type ResolvedProviderId = "demo" | "verda" | "codex" | "openai" | "eve";

export interface ActiveModel {
  id: string;
  label: string;
  provider: Exclude<ProviderId, "auto">;
  modelId: string;
  accentColor: string;
  notes?: string;
}

export type TaskStatus = "todo" | "in_progress" | "blocked" | "done";
export type TaskPriority = "low" | "medium" | "high" | "urgent";
export type StickyColor = "yellow" | "pink" | "cyan" | "lime" | "amber";

export type AgentActivity =
  | "idle"
  | "walking_to_board"
  | "walking_to_desk"
  | "walking_to_peer"
  | "walking_to_ceo"
  | "working"
  | "talking"
  | "waiting_for_decision"
  | "paused";

export interface Vec2 {
  x: number;
  z: number;
}

export interface AgentLogEntry {
  id: string;
  timestamp: number;
  kind: "thought" | "action" | "speech" | "escalation" | "directive" | "artifact" | "error";
  text: string;
  meta?: string;
}

export interface Employee {
  id: string;
  name: string;
  role: string;
  department: "engineering" | "product" | "design" | "operations" | "growth";
  specialty: string;
  managerId: string; // "ceo" or another Employee.id
  isManager: boolean;
  provider: ProviderId;
  model?: string; // ActiveModel.id or raw model name
  modelEntryId?: string; // references ActiveModel.id from the Model Table
  avatarColor: string;
  hairColor: string;
  skinTone: string;
  deskIndex: number;
  activity: AgentActivity;
  currentTaskId: string | null;
  targetPos: Vec2;
  targetFacing?: number;
  talkingToId: string | null; // employee id or "ceo"
  speechBubble: string | null;
  speechExpiresAt: number;
  attentionBeacon: boolean; // pulses amber "!" when waiting on CEO
  eveSessionId?: string;
  eveContinuationToken?: string;
  logs: AgentLogEntry[];
  artifacts: string[]; // relative file paths inside workspace/
}

export interface TaskNote {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  color: StickyColor;
  assigneeId: string | null; // null => routed through manager / auto-triage
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  outputSummary: string;
  artifactFiles: string[];
  blockedReason: string | null;
  escalationId: string | null;
}

export interface EscalationItem {
  id: string;
  taskId: string;
  fromEmployeeId: string;
  originEmployeeId: string; // original IC who raised it
  chain: string[]; // e.g. ["Alex Rivera", "Maya Chen", "CEO"]
  question: string;
  context: string;
  options: string[];
  status: "pending" | "resolved";
  resolution?: string;
  createdAt: number;
  resolvedAt?: number;
}

export interface CommEvent {
  id: string;
  timestamp: number;
  fromId: string; // employee id or "ceo"
  fromName: string;
  toId: string; // employee id, "ceo", or "all"
  toName: string;
  kind: "peer" | "escalation" | "directive" | "shout" | "proximity" | "board";
  message: string;
}

export interface ShoutEvent {
  id: string;
  origin: Vec2;
  message: string;
  mode: "shout" | "proximity";
  targetIds: string[];
  timestamp: number;
}

export interface ProviderConfigPublic {
  defaultProvider: ProviderId;
  verdaConfigured: boolean;
  verdaBaseUrl: string;
  verdaModel: string;
  codexAvailable: boolean;
  codexModel: string;
  openaiConfigured: boolean;
  openaiBaseUrl: string;
  openaiModel: string;
  eveConfigured: boolean;
  eveBaseUrl: string;
  audioTranscriptionAvailable: boolean;
  ttsAvailable: boolean;
}

export interface ProviderConfigUpdate {
  defaultProvider?: ProviderId;
  verdaApiKey?: string;
  verdaBaseUrl?: string;
  verdaModel?: string;
  codexModel?: string;
  openaiApiKey?: string;
  openaiBaseUrl?: string;
  openaiModel?: string;
  eveBaseUrl?: string;
  eveApiKey?: string;
}

export interface WorldSnapshot {
  employees: Employee[];
  tasks: TaskNote[];
  escalations: EscalationItem[];
  comms: CommEvent[];
  models: ActiveModel[];
  providers: ProviderConfigPublic;
  lastShout: ShoutEvent | null;
  serverTime: number;
}

export type ServerWsMessage =
  | { type: "snapshot"; payload: WorldSnapshot }
  | { type: "shout"; payload: ShoutEvent }
  | { type: "toast"; payload: { level: "info" | "warn" | "success"; text: string } };

export type ClientWsMessage = {
  type: "ceo_pose";
  payload: { x: number; z: number; yaw: number };
};
