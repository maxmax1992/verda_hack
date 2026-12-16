import * as THREE from "three";
import { addAvatarExtremities, createAvatarHead } from "./avatar";
import { DESK_SLOTS, HOUSE_COLLIDERS } from "../../shared/houseLayout";
import type { ActiveModel, Employee, ProviderConfigPublic, Vec2 } from "../../shared/types";
import { NavGrid, resolveCircleColliders } from "./physics";
import {
  getShirtStyleKey,
  resolveEmployeeShirtStyle,
  ShirtMaterialCache,
  type ShirtStyle,
} from "./shirts";
import {
  createMonitorTexture,
  createNameplateTexture,
  createSpeechBubbleTexture,
} from "./textures";

interface NpcVisual {
  id: string;
  employee: Employee;
  root: THREE.Group;
  hitMesh: THREE.Mesh;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  torso: THREE.Mesh;
  sleeveMeshes: THREE.Mesh[];
  collarMeshes: THREE.Mesh[];
  shirtSig: string;
  head: THREE.Mesh;
  nameSprite: THREE.Sprite;
  nameSig: string;
  speechSprite: THREE.Sprite;
  speechSig: string;
  beaconMesh: THREE.Mesh;
  pos: Vec2;
  yaw: number;
  path: Vec2[];
  lastTargetKey: string;
  walkPhase: number;
}

function normalizeAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function formatActivityShort(activity: Employee["activity"]): string {
  switch (activity) {
    case "working":
      return "Working";
    case "walking_to_board":
      return "At Board";
    case "walking_to_desk":
      return "To Desk";
    case "walking_to_peer":
      return "Syncing";
    case "walking_to_ceo":
      return "Needs CEO!";
    case "talking":
      return "Talking";
    case "waiting_for_decision":
      return "Blocked";
    case "paused":
      return "Paused";
    default:
      return "Ready";
  }
}

export class NpcManager {
  private nav = new NavGrid(HOUSE_COLLIDERS, 0.4, 0.34);
  private npcs = new Map<string, NpcVisual>();
  private commArcGroup = new THREE.Group();
  private activeMonitorTextures = new Map<string, THREE.CanvasTexture>();
  private idleMonitorTex = createMonitorTexture(false);
  private monitorStates = new Map<number, string>();
  private shirtMaterials = new ShirtMaterialCache();

  constructor(
    private scene: THREE.Scene,
    private monitorScreens: Map<number, THREE.Mesh>
  ) {
    scene.add(this.commArcGroup);
  }

  getInteractableMeshes(): THREE.Object3D[] {
    return Array.from(this.npcs.values()).map((n) => n.hitMesh);
  }

  getNpcWorldPosition(id: string): Vec2 | null {
    const npc = this.npcs.get(id);
    return npc ? { x: npc.pos.x, z: npc.pos.z } : null;
  }

  getNearestEmployee(ceoPos: Vec2, maxDist = 6.5): { employee: Employee; distance: number } | null {
    let best: { employee: Employee; distance: number } | null = null;
    for (const npc of this.npcs.values()) {
      const dist = Math.hypot(npc.pos.x - ceoPos.x, npc.pos.z - ceoPos.z);
      if (dist <= maxDist && (!best || dist < best.distance)) {
        best = { employee: npc.employee, distance: dist };
      }
    }
    return best;
  }

  sync(employees: Employee[], providers?: ProviderConfigPublic, models?: ActiveModel[]) {
    const liveIds = new Set(employees.map((e) => e.id));

    for (const [id, npc] of this.npcs) {
      if (!liveIds.has(id)) {
        this.scene.remove(npc.root);
        this.npcs.delete(id);
      }
    }

    const activeDeskByIndex = new Map<number, { active: boolean; color: string }>();

    for (const emp of employees) {
      let npc = this.npcs.get(emp.id);
      const targetKey = `${emp.targetPos.x.toFixed(2)},${emp.targetPos.z.toFixed(2)}`;
      const shirtStyle = resolveEmployeeShirtStyle(emp, providers, models);
      const shirtSig = getShirtStyleKey(shirtStyle);

      if (!npc) {
        npc = this.createNpcVisual(emp, shirtStyle);
        this.npcs.set(emp.id, npc);
        this.scene.add(npc.root);
      } else {
        npc.employee = emp;
        if (npc.lastTargetKey !== targetKey) {
          npc.lastTargetKey = targetKey;
          npc.path = this.nav.findPath(npc.pos, emp.targetPos);
        }
        if (npc.shirtSig !== shirtSig) {
          this.applyShirtStyle(npc, shirtStyle);
          npc.shirtSig = shirtSig;
        }
      }

      // Update nameplate if status or alert changed
      const statusLabel = formatActivityShort(emp.activity);
      const nameSig = `${emp.name}|${emp.role}|${statusLabel}|${emp.attentionBeacon}`;
      if (npc.nameSig !== nameSig) {
        const mat = npc.nameSprite.material as THREE.SpriteMaterial;
        mat.map?.dispose();
        mat.map = createNameplateTexture(emp.name, emp.role, statusLabel, emp.avatarColor, emp.attentionBeacon);
        mat.needsUpdate = true;
        npc.nameSig = nameSig;
      }

      // Update speech bubble
      const now = Date.now();
      const showSpeech = Boolean(emp.speechBubble && emp.speechExpiresAt > now);
      if (showSpeech && emp.speechBubble) {
        const sig = `${emp.speechBubble}|${emp.attentionBeacon}`;
        if (npc.speechSig !== sig) {
          const mat = npc.speechSprite.material as THREE.SpriteMaterial;
          mat.map?.dispose();
          mat.map = createSpeechBubbleTexture(emp.speechBubble, emp.attentionBeacon);
          mat.needsUpdate = true;
          npc.speechSig = sig;
        }
        npc.speechSprite.visible = true;
      } else {
        npc.speechSprite.visible = false;
      }

      npc.beaconMesh.visible = emp.attentionBeacon;
      npc.hitMesh.userData = {
        interactable: {
          kind: "employee",
          employeeId: emp.id,
          label: `${emp.name} (${emp.role})`,
        },
      };

      activeDeskByIndex.set(emp.deskIndex, {
        active: emp.activity === "working" || Boolean(emp.currentTaskId),
        color: emp.avatarColor,
      });
    }

    // Update workstation monitors to glow bright when occupied & actively working
    for (const slot of DESK_SLOTS) {
      const screen = this.monitorScreens.get(slot.index);
      if (!screen) continue;
      const state = activeDeskByIndex.get(slot.index);
      const sig = state?.active ? `on:${state.color}` : "off";
      if (this.monitorStates.get(slot.index) !== sig) {
        this.monitorStates.set(slot.index, sig);
        const mat = screen.material as THREE.MeshBasicMaterial;
        if (state?.active) {
          let tex = this.activeMonitorTextures.get(state.color);
          if (!tex) {
            tex = createMonitorTexture(true, state.color);
            this.activeMonitorTextures.set(state.color, tex);
          }
          mat.map = tex;
        } else {
          mat.map = this.idleMonitorTex;
        }
        mat.needsUpdate = true;
      }
    }
  }

  private applyShirtStyle(npc: NpcVisual, style: ShirtStyle) {
    const set = this.shirtMaterials.get(style);
    npc.torso.material = set.torsoMaterials;
    for (const mesh of npc.sleeveMeshes) {
      mesh.material = set.sleeveMaterial;
    }
    for (const mesh of npc.collarMeshes) {
      mesh.material = set.collarMaterial;
    }
  }

  private createShortSleeveArm(
    sideX: number,
    skinMat: THREE.Material,
    sleeveMat: THREE.Material,
    collarMat: THREE.Material,
    sleeveMeshes: THREE.Mesh[],
    collarMeshes: THREE.Mesh[]
  ): THREE.Group {
    const armGroup = new THREE.Group();
    armGroup.position.set(sideX, 0.94, 0);

    const bareArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 6, 10), skinMat);
    bareArm.castShadow = true;
    armGroup.add(bareArm);

    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.083, 0.21, 14), sleeveMat);
    sleeve.position.set(0, 0.13, 0);
    sleeve.castShadow = true;
    armGroup.add(sleeve);
    sleeveMeshes.push(sleeve);

    const shoulderCap = new THREE.Mesh(
      new THREE.SphereGeometry(0.076, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55),
      sleeveMat
    );
    shoulderCap.position.set(0, 0.232, 0);
    shoulderCap.castShadow = true;
    armGroup.add(shoulderCap);
    sleeveMeshes.push(shoulderCap);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.082, 0.008, 6, 16), collarMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0.028, 0);
    armGroup.add(cuff);
    collarMeshes.push(cuff);

    return armGroup;
  }

  private createNpcVisual(emp: Employee, shirtStyle: ShirtStyle): NpcVisual {
    const root = new THREE.Group();
    const startPos = { ...emp.targetPos };
    root.position.set(startPos.x, 0, startPos.z);

    const shirtSet = this.shirtMaterials.get(shirtStyle);
    const pantsMat = new THREE.MeshStandardMaterial({ color: "#2b323d", roughness: 0.82 });
    const skinMat = new THREE.MeshStandardMaterial({ color: emp.skinTone, roughness: 0.6 });
    const hairMat = new THREE.MeshStandardMaterial({ color: emp.hairColor, roughness: 0.78 });
    const eyeMat = new THREE.MeshBasicMaterial({ color: "#15181e" });

    // Invisible generous cylinder hitbox for effortless raycast targeting
    const hitMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 1.85, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 0.92;
    hitMesh.userData = {
      interactable: { kind: "employee", employeeId: emp.id, label: `${emp.name} (${emp.role})` },
    };
    root.add(hitMesh);

    const leftLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 6, 10), pantsMat);
    leftLeg.position.set(-0.1, 0.33, 0);
    leftLeg.castShadow = true;
    root.add(leftLeg);

    const rightLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.44, 6, 10), pantsMat);
    rightLeg.position.set(0.1, 0.33, 0);
    rightLeg.castShadow = true;
    root.add(rightLeg);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.24), shirtSet.torsoMaterials);
    torso.position.set(0, 0.96, 0);
    torso.castShadow = true;
    root.add(torso);

    const sleeveMeshes: THREE.Mesh[] = [];
    const collarMeshes: THREE.Mesh[] = [];

    // Neck & ribbed crewneck T-shirt collar
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.068, 0.12, 12), skinMat);
    neck.position.set(0, 1.28, 0);
    neck.castShadow = true;
    root.add(neck);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.088, 0.022, 8, 20),
      shirtSet.collarMaterial
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(0, 1.238, -0.006);
    root.add(collar);
    collarMeshes.push(collar);

    // Subtle brass lapel pin for managers (placed near upper shoulder so chest logo stays clear)
    if (emp.isManager) {
      const badge = new THREE.Mesh(
        new THREE.BoxGeometry(0.055, 0.028, 0.015),
        new THREE.MeshStandardMaterial({ color: "#e6b84c", metalness: 0.85, roughness: 0.25 })
      );
      badge.position.set(0.155, 1.175, -0.124);
      root.add(badge);
    }

    const leftArm = this.createShortSleeveArm(
      -0.29,
      skinMat,
      shirtSet.sleeveMaterial,
      shirtSet.collarMaterial,
      sleeveMeshes,
      collarMeshes
    );
    root.add(leftArm);

    const rightArm = this.createShortSleeveArm(
      0.29,
      skinMat,
      shirtSet.sleeveMaterial,
      shirtSet.collarMaterial,
      sleeveMeshes,
      collarMeshes
    );
    root.add(rightArm);

    const head = createAvatarHead(skinMat, hairMat);
    root.add(head);
    addAvatarExtremities([leftArm, rightArm], [leftLeg, rightLeg], skinMat, pantsMat);

    // Floating Nameplate
    const nameMat = new THREE.SpriteMaterial({
      toneMapped: false,
      map: createNameplateTexture(emp.name, emp.role, formatActivityShort(emp.activity), emp.avatarColor, emp.attentionBeacon),
      transparent: true,
      depthWrite: false,
    });
    const nameSprite = new THREE.Sprite(nameMat);
    nameSprite.scale.set(1.8, 0.48, 1);
    nameSprite.position.set(0, 2.02, 0);
    root.add(nameSprite);

    // Floating Speech Bubble
    const speechMat = new THREE.SpriteMaterial({
      toneMapped: false,
      map: createSpeechBubbleTexture("..."),
      transparent: true,
      depthWrite: false,
    });
    const speechSprite = new THREE.Sprite(speechMat);
    speechSprite.scale.set(2.6, 0.8, 1);
    speechSprite.position.set(0, 2.66, 0);
    speechSprite.visible = false;
    root.add(speechSprite);

    // Escalation Attention Beacon (golden spinning octahedron)
    const beaconMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.14, 0),
      new THREE.MeshStandardMaterial({
        color: "#fbbf24",
        emissive: "#d97706",
        emissiveIntensity: 0.7,
        roughness: 0.2,
      })
    );
    beaconMesh.position.set(0, 2.98, 0);
    beaconMesh.visible = emp.attentionBeacon;
    root.add(beaconMesh);

    const initialYaw = emp.targetFacing ?? 0;
    root.rotation.y = initialYaw;

    return {
      id: emp.id,
      employee: emp,
      root,
      hitMesh,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      torso,
      sleeveMeshes,
      collarMeshes,
      shirtSig: getShirtStyleKey(shirtStyle),
      head,
      nameSprite,
      nameSig: "",
      speechSprite,
      speechSig: "",
      beaconMesh,
      pos: startPos,
      yaw: initialYaw,
      path: [],
      lastTargetKey: `${emp.targetPos.x.toFixed(2)},${emp.targetPos.z.toFixed(2)}`,
      walkPhase: Math.random() * Math.PI * 2,
    };
  }

  update(dt: number, elapsed: number, ceoPos: Vec2) {
    const now = Date.now();
    const list = Array.from(this.npcs.values());

    // Clear and rebuild lightweight communication arcs between active talking pairs
    while (this.commArcGroup.children.length > 0) {
      const child = this.commArcGroup.children.pop() as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    const drawnPairs = new Set<string>();

    for (const npc of list) {
      // Auto-hide expired speech bubbles locally between snapshots
      if (npc.speechSprite.visible && npc.employee.speechExpiresAt < now) {
        npc.speechSprite.visible = false;
      }

      // Advance along A* path
      let isMoving = false;
      if (npc.path.length > 0) {
        const next = npc.path[0];
        const dx = next.x - npc.pos.x;
        const dz = next.z - npc.pos.z;
        const dist = Math.hypot(dx, dz);
        const speed = 2.6;

        if (dist < 0.14) {
          npc.pos.x = next.x;
          npc.pos.z = next.z;
          npc.path.shift();
        } else {
          isMoving = true;
          const step = Math.min(dist, speed * dt);
          npc.pos.x += (dx / dist) * step;
          npc.pos.z += (dz / dist) * step;
          const desiredYaw = Math.atan2(-dx, -dz);
          const diff = normalizeAngle(desiredYaw - npc.yaw);
          npc.yaw += diff * Math.min(1, dt * 8);
        }
      } else if (npc.employee.targetFacing !== undefined) {
        const diff = normalizeAngle(npc.employee.targetFacing - npc.yaw);
        npc.yaw += diff * Math.min(1, dt * 6);
      }

      // Gentle NPC-to-NPC separation so coworkers never stand inside each other
      for (const other of list) {
        if (other.id === npc.id) continue;
        const sdx = npc.pos.x - other.pos.x;
        const sdz = npc.pos.z - other.pos.z;
        const sdist = Math.hypot(sdx, sdz);
        if (sdist > 0.001 && sdist < 0.78) {
          const push = (0.78 - sdist) * 0.5 * Math.min(1, dt * 6);
          npc.pos.x += (sdx / sdist) * push;
          npc.pos.z += (sdz / sdist) * push;
        }
      }

      // Enforce house wall & furniture collisions
      const clamped = resolveCircleColliders(npc.pos.x, npc.pos.z, 0.3, HOUSE_COLLIDERS);
      npc.pos.x = clamped.x;
      npc.pos.z = clamped.z;

      npc.root.position.set(npc.pos.x, 0, npc.pos.z);
      npc.root.rotation.y = npc.yaw;

      // Keep distant names legible while leaving room above the head at close range.
      const distance = Math.hypot(npc.pos.x - ceoPos.x, npc.pos.z - ceoPos.z);
      const width = THREE.MathUtils.clamp(distance * 0.26, 1.25, 2.8);
      npc.nameSprite.scale.set(width, width * 112 / 420, 1);
      npc.nameSprite.position.y = 1.79 + width * 56 / 420;
      npc.speechSprite.position.y = npc.nameSprite.position.y + width * 56 / 420 + 0.4;

      // Procedural character animations
      if (isMoving) {
        npc.walkPhase += dt * 9.5;
        const s = Math.sin(npc.walkPhase);
        npc.leftLeg.rotation.x = s * 0.5;
        npc.rightLeg.rotation.x = -s * 0.5;
        npc.leftArm.rotation.x = -s * 0.42;
        npc.rightArm.rotation.x = s * 0.42;
        npc.root.position.y = Math.abs(s) * 0.035;
      } else if (npc.employee.activity === "working") {
        // Typing hands at workstation
        npc.leftLeg.rotation.x = 0;
        npc.rightLeg.rotation.x = 0;
        npc.leftArm.rotation.x = -0.65 + Math.sin(elapsed * 11 + npc.pos.x) * 0.08;
        npc.rightArm.rotation.x = -0.65 + Math.cos(elapsed * 12 + npc.pos.z) * 0.08;
        npc.root.position.y = 0;
      } else if (npc.employee.activity === "talking" || npc.employee.attentionBeacon) {
        npc.leftLeg.rotation.x = 0;
        npc.rightLeg.rotation.x = 0;
        npc.leftArm.rotation.x = -0.22 + Math.sin(elapsed * 5.5) * 0.16;
        npc.rightArm.rotation.x = -0.28 + Math.cos(elapsed * 6.0) * 0.16;
        npc.root.position.y = 0;
      } else {
        npc.leftLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        npc.rightLeg.rotation.x *= Math.max(0, 1 - dt * 10);
        npc.leftArm.rotation.x *= Math.max(0, 1 - dt * 10);
        npc.rightArm.rotation.x *= Math.max(0, 1 - dt * 10);
        npc.root.position.y = Math.sin(elapsed * 2 + npc.pos.x) * 0.008;
      }

      if (npc.beaconMesh.visible) {
        npc.beaconMesh.rotation.y = elapsed * 3.2;
        npc.beaconMesh.position.y = 3.27 + Math.sin(elapsed * 5.5) * 0.1;
      }

      // Draw glowing arc when actively talking to a colleague or escalating to the CEO
      if (npc.employee.talkingToId) {
        const targetId = npc.employee.talkingToId;
        const pairKey = [npc.id, targetId].sort().join(":");
        if (!drawnPairs.has(pairKey)) {
          drawnPairs.add(pairKey);
          const targetPos =
            targetId === "ceo" ? ceoPos : this.npcs.get(targetId)?.pos ?? null;
          if (targetPos) {
            const p0 = new THREE.Vector3(npc.pos.x, 1.68, npc.pos.z);
            const p2 = new THREE.Vector3(targetPos.x, 1.68, targetPos.z);
            const mid = p0.clone().lerp(p2, 0.5);
            mid.y += 0.65 + Math.sin(elapsed * 4) * 0.08;
            const curve = new THREE.QuadraticBezierCurve3(p0, mid, p2);
            const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(18));
            const mat = new THREE.LineBasicMaterial({
              color: targetId === "ceo" ? "#f59e0b" : "#38bdf8",
              transparent: true,
              opacity: 0.78,
            });
            this.commArcGroup.add(new THREE.Line(geo, mat));
          }
        }
      }
    }
  }

  dispose() {
    this.idleMonitorTex.dispose();
    for (const t of this.activeMonitorTextures.values()) t.dispose();
    this.activeMonitorTextures.clear();
    this.shirtMaterials.dispose();
  }
}
