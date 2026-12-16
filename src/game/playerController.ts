import * as THREE from "three";
import { CEO_SPAWN, HOUSE_COLLIDERS } from "../../shared/houseLayout";
import { clampCameraRay, resolveCircleColliders } from "./physics";

export type CameraMode = "fps" | "third_person";

export class PlayerController {
  readonly position = new THREE.Vector3(CEO_SPAWN.x, 0, CEO_SPAWN.z);
  yaw = CEO_SPAWN.yaw;
  pitch = -0.04;
  mode: CameraMode = "fps";

  private keys = new Set<string>();
  private velocityY = 0;
  private grounded = true;
  private walkPhase = 0;
  private pointerLocked = false;
  private draggingLook = false;
  private lastMouse = { x: 0, y: 0 };
  private avatarGroup: THREE.Group;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private leftArm: THREE.Mesh;
  private rightArm: THREE.Mesh;
  private uiBlocked = false;

  onModeChange?: (mode: CameraMode) => void;
  onPointerLockChange?: (locked: boolean) => void;

  constructor(
    private camera: THREE.PerspectiveCamera,
    private domElement: HTMLElement,
    scene: THREE.Scene
  ) {
    // Build stylized CEO 3D avatar (visible in 3rd-person mode!)
    const built = this.createCeoAvatar();
    this.avatarGroup = built.group;
    this.leftLeg = built.leftLeg;
    this.rightLeg = built.rightLeg;
    this.leftArm = built.leftArm;
    this.rightArm = built.rightArm;
    this.avatarGroup.visible = false;
    scene.add(this.avatarGroup);

    this.bindEvents();
    this.syncCamera(0);
  }

  private createCeoAvatar() {
    const group = new THREE.Group();
    const blazerMat = new THREE.MeshStandardMaterial({ color: "#283548", roughness: 0.58 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: "#f2ece1", roughness: 0.78 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: "#1e242e", roughness: 0.78 });
    const skinMat = new THREE.MeshStandardMaterial({ color: "#edc4a2", roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: "#281e18", roughness: 0.75 });
    const goldMat = new THREE.MeshStandardMaterial({ color: "#d4a64a", roughness: 0.3, metalness: 0.8 });

    const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.46, 6, 10), pantsMat);
    leftLeg.position.set(-0.11, 0.34, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.46, 6, 10), pantsMat);
    rightLeg.position.set(0.11, 0.34, 0);
    rightLeg.castShadow = true;
    group.add(rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 0.25), blazerMat);
    torso.position.set(0, 0.98, 0);
    torso.castShadow = true;
    group.add(torso);

    const turtleneck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.16, 12), shirtMat);
    turtleneck.position.set(0, 1.3, 0);
    group.add(turtleneck);

    // Subtle golden CEO lapel pin
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.02), goldMat);
    pin.position.set(0.12, 1.12, -0.13);
    group.add(pin);

    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.38, 6, 10), blazerMat);
    leftArm.position.set(-0.3, 0.96, 0);
    leftArm.castShadow = true;
    group.add(leftArm);

    const rightArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.38, 6, 10), blazerMat);
    rightArm.position.set(0.3, 0.96, 0);
    rightArm.castShadow = true;
    group.add(rightArm);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.175, 16, 16), skinMat);
    head.position.set(0, 1.5, 0);
    head.castShadow = true;
    group.add(head);

    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.184, 14, 14, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat);
    hair.position.set(0, 1.53, 0.02);
    group.add(hair);

    return { group, leftLeg, rightLeg, leftArm, rightArm };
  }

  setUiBlocked(blocked: boolean) {
    this.uiBlocked = blocked;
    if (blocked) {
      this.keys.clear();
      this.draggingLook = false;
      if (document.pointerLockElement === this.domElement) {
        document.exitPointerLock();
      }
    }
  }

  toggleMode(): CameraMode {
    this.mode = this.mode === "fps" ? "third_person" : "fps";
    this.avatarGroup.visible = this.mode === "third_person";
    this.onModeChange?.(this.mode);
    return this.mode;
  }

  requestPointerLock() {
    if (this.uiBlocked) return;
    try {
      this.domElement.requestPointerLock?.();
    } catch {
      // fallback drag-look still works
    }
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  private onKeyDown = (e: KeyboardEvent) => {
    if (this.uiBlocked) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    this.keys.add(e.code);
    if (e.code === "Space" && this.grounded) {
      this.velocityY = 4.2;
      this.grounded = false;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private onMouseMove = (e: MouseEvent) => {
    if (this.uiBlocked) return;
    if (this.pointerLocked) {
      this.yaw -= e.movementX * 0.0022;
      this.pitch = Math.max(-1.05, Math.min(0.85, this.pitch - e.movementY * 0.0022));
    } else if (this.draggingLook) {
      const dx = e.clientX - this.lastMouse.x;
      const dy = e.clientY - this.lastMouse.y;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      this.yaw -= dx * 0.004;
      this.pitch = Math.max(-1.05, Math.min(0.85, this.pitch - dy * 0.004));
    }
  };

  private onMouseDown = (e: MouseEvent) => {
    if (this.uiBlocked) return;
    if (e.button === 2 || e.button === 0) {
      this.draggingLook = true;
      this.lastMouse = { x: e.clientX, y: e.clientY };
    }
  };

  private onMouseUp = () => {
    this.draggingLook = false;
  };

  private onPointerLockState = () => {
    this.pointerLocked = document.pointerLockElement === this.domElement;
    this.onPointerLockChange?.(this.pointerLocked);
  };

  private bindEvents() {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousemove", this.onMouseMove);
    this.domElement.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    document.addEventListener("pointerlockchange", this.onPointerLockState);
  }

  dispose() {
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    this.domElement.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    document.removeEventListener("pointerlockchange", this.onPointerLockState);
  }

  update(dt: number) {
    let moveForward = 0;
    let moveRight = 0;

    if (!this.uiBlocked) {
      if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) moveForward += 1;
      if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) moveForward -= 1;
      if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) moveRight += 1;
      if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) moveRight -= 1;
    }

    const sprinting = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");
    const speed = sprinting ? 6.2 : 4.0;

    const len = Math.hypot(moveForward, moveRight);
    let moving = false;
    if (len > 0) {
      moving = true;
      const nf = moveForward / len;
      const nr = moveRight / len;
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      // Forward is (-sinY, -cosY), Right is (cosY, -sinY)
      const dx = (-sinY * nf + cosY * nr) * speed * dt;
      const dz = (-cosY * nf - sinY * nr) * speed * dt;

      const resolved = resolveCircleColliders(
        this.position.x + dx,
        this.position.z + dz,
        0.38,
        HOUSE_COLLIDERS
      );
      this.position.x = resolved.x;
      this.position.z = resolved.z;
    }

    // Gentle vertical jump physics
    if (!this.grounded || this.position.y > 0) {
      this.velocityY -= 12.5 * dt;
      this.position.y += this.velocityY * dt;
      if (this.position.y <= 0) {
        this.position.y = 0;
        this.velocityY = 0;
        this.grounded = true;
      }
    }

    // Walk animation for head bob & 3rd-person CEO limbs
    if (moving && this.grounded) {
      this.walkPhase += dt * (sprinting ? 12 : 8.5);
    } else {
      this.walkPhase *= Math.max(0, 1 - dt * 10);
    }

    this.syncCamera(moving ? Math.sin(this.walkPhase) : 0);
  }

  private syncCamera(stride: number) {
    this.avatarGroup.position.copy(this.position);
    this.avatarGroup.rotation.y = this.yaw;

    // Swing limbs smoothly in 3rd-person
    const swing = stride * 0.45;
    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.7;
    this.rightArm.rotation.x = swing * 0.7;

    const sinY = Math.sin(this.yaw);
    const cosY = Math.cos(this.yaw);

    if (this.mode === "fps") {
      const bob = Math.abs(stride) * 0.035;
      this.camera.position.set(this.position.x, this.position.y + 1.62 + bob, this.position.z);
      const euler = new THREE.Euler(this.pitch, this.yaw, 0, "YXZ");
      this.camera.quaternion.setFromEuler(euler);
    } else {
      // Smooth over-the-shoulder 3rd-person camera with wall collision clamp
      const dist = 3.1;
      const shoulderOffset = 0.35;
      const desired = {
        x: this.position.x + sinY * dist + cosY * shoulderOffset,
        z: this.position.z + cosY * dist - sinY * shoulderOffset,
      };
      const clamped = clampCameraRay(
        { x: this.position.x, z: this.position.z },
        desired,
        HOUSE_COLLIDERS,
        0.28
      );
      const camY = Math.max(1.3, Math.min(3.45, this.position.y + 2.25 - this.pitch * 1.15));
      this.camera.position.set(clamped.x, camY, clamped.z);

      const lookTarget = new THREE.Vector3(
        this.position.x - sinY * 4.5,
        this.position.y + 1.48 + this.pitch * 2.2,
        this.position.z - cosY * 4.5
      );
      this.camera.lookAt(lookTarget);
    }
  }
}
