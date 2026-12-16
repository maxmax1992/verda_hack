import * as THREE from "three";
import type { Employee, ShoutEvent, WorldSnapshot } from "../../shared/types";
import { ShoutEffects } from "./effects";
import { buildHouseScene, type BuiltHouse } from "./houseBuilder";
import { Kanban3D } from "./kanban3d";
import { ModelTable3D } from "./modelTable3d";
import { NpcManager } from "./npcManager";
import { PlayerController, type CameraMode } from "./playerController";

export interface TargetPrompt {
  kind: "board" | "employee" | "model_table";
  label: string;
  employeeId?: string;
  taskId?: string;
}

export interface WorldCallbacks {
  onTargetChange?: (target: TargetPrompt | null) => void;
  onNearbyEmployeeChange?: (nearby: { employee: Employee; distance: number } | null) => void;
  onCameraModeChange?: (mode: CameraMode) => void;
  onPointerLockChange?: (locked: boolean) => void;
  onCeoPose?: (pose: { x: number; z: number; yaw: number }) => void;
  onInteract?: (target: TargetPrompt) => void;
}

export class FounderHouseWorld {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private house: BuiltHouse;
  private player: PlayerController;
  private kanban: Kanban3D;
  private modelTable: ModelTable3D;
  private npcs: NpcManager;
  private effects: ShoutEffects;
  private raycaster = new THREE.Raycaster();
  private rafId = 0;
  private clock = new THREE.Clock();
  private lastPoseEmit = 0;
  private currentTarget: TargetPrompt | null = null;
  private lastTargetSig = "";
  private lastNearbyId = "";
  private latestSnapshot: WorldSnapshot | null = null;

  constructor(
    private container: HTMLElement,
    private callbacks: WorldCallbacks
  ) {
    this.scene = new THREE.Scene();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(64, width / height, 0.1, 160);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;

    container.appendChild(this.renderer.domElement);

    this.house = buildHouseScene(this.scene);
    this.player = new PlayerController(this.camera, this.renderer.domElement, this.scene);
    this.kanban = new Kanban3D(this.scene);
    this.modelTable = new ModelTable3D(this.scene);
    this.npcs = new NpcManager(this.scene, this.house.monitorScreens);
    this.effects = new ShoutEffects(this.scene);

    this.player.onModeChange = (mode) => this.callbacks.onCameraModeChange?.(mode);
    this.player.onPointerLockChange = (locked) => this.callbacks.onPointerLockChange?.(locked);

    window.addEventListener("resize", this.onResize);
    this.renderer.domElement.addEventListener("contextmenu", this.preventContext);

    this.loop();
  }

  private preventContext = (e: Event) => e.preventDefault();

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  setUiBlocked(blocked: boolean) {
    this.player.setUiBlocked(blocked);
  }

  toggleCameraMode(): CameraMode {
    return this.player.toggleMode();
  }

  lockPointer() {
    this.player.requestPointerLock();
  }

  getCeoPose() {
    return { x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw };
  }

  triggerCurrentInteraction(): boolean {
    if (!this.currentTarget) return false;
    this.callbacks.onInteract?.(this.currentTarget);
    return true;
  }

  syncSnapshot(snapshot: WorldSnapshot) {
    this.latestSnapshot = snapshot;
    this.kanban.sync(snapshot.tasks, snapshot.employees);
    this.modelTable.sync(snapshot.models);
    this.npcs.sync(snapshot.employees, snapshot.providers, snapshot.models);
  }

  triggerShoutEffect(shout: ShoutEvent) {
    this.effects.spawn(shout.origin, shout.mode);
  }

  private detectCrosshairTarget() {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    this.raycaster.far = this.player.mode === "fps" ? 6.2 : 8.8;

    const candidates: THREE.Object3D[] = [
      ...this.house.interactables,
      ...this.kanban.getInteractableMeshes(),
      ...this.modelTable.getInteractableMeshes(),
      ...this.npcs.getInteractableMeshes(),
    ];

    const hits = this.raycaster.intersectObjects(candidates, false);
    let prompt: TargetPrompt | null = null;

    if (hits.length > 0) {
      const data = hits[0].object.userData?.interactable as
        | { kind: "board"; label: string; taskId?: string }
        | { kind: "employee"; employeeId: string; label: string }
        | { kind: "desk"; deskIndex: number; label: string }
        | { kind: "model_table"; label: string }
        | undefined;

      if (data?.kind === "board") {
        prompt = { kind: "board", label: data.label, taskId: data.taskId };
      } else if (data?.kind === "model_table") {
        prompt = { kind: "model_table", label: data.label };
      } else if (data?.kind === "employee") {
        prompt = { kind: "employee", employeeId: data.employeeId, label: data.label };
      } else if (data?.kind === "desk" && this.latestSnapshot) {
        const owner = this.latestSnapshot.employees.find((e) => e.deskIndex === data.deskIndex);
        if (owner) {
          prompt = {
            kind: "employee",
            employeeId: owner.id,
            label: `${owner.name}'s Workstation`,
          };
        }
      }
    }

    const sig = prompt ? `${prompt.kind}:${prompt.employeeId ?? ""}:${prompt.taskId ?? ""}:${prompt.label}` : "";
    if (sig !== this.lastTargetSig) {
      this.lastTargetSig = sig;
      this.currentTarget = prompt;
      this.callbacks.onTargetChange?.(prompt);
    }
  }

  private loop = () => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    const elapsed = this.clock.elapsedTime;

    this.player.update(dt);
    const ceoPos = { x: this.player.position.x, z: this.player.position.z };

    this.kanban.update(dt, elapsed);
    this.modelTable.update(elapsed);
    this.npcs.update(dt, elapsed, ceoPos);
    this.effects.update(dt);
    this.detectCrosshairTarget();

    // Update nearby employee for proximity voice talk
    const nearby = this.npcs.getNearestEmployee(ceoPos, 6.2);
    const nearbyKey = nearby ? `${nearby.employee.id}:${Math.round(nearby.distance)}` : "";
    if (nearbyKey !== this.lastNearbyId) {
      this.lastNearbyId = nearbyKey;
      this.callbacks.onNearbyEmployeeChange?.(nearby);
    }

    // Throttled CEO pose sync to backend (~4Hz) so escalating managers walk toward the CEO
    if (elapsed - this.lastPoseEmit > 0.25) {
      this.lastPoseEmit = elapsed;
      this.callbacks.onCeoPose?.({ x: ceoPos.x, z: ceoPos.z, yaw: this.player.yaw });
    }

    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this.onResize);
    this.renderer.domElement.removeEventListener("contextmenu", this.preventContext);
    this.player.dispose();
    this.kanban.dispose();
    this.modelTable.dispose();
    this.npcs.dispose();
    this.effects.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
