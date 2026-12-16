import * as THREE from "three";
import { BOARD_POSITION } from "../../shared/houseLayout";
import type { Employee, TaskNote, TaskStatus } from "../../shared/types";
import { createStickyNoteTexture } from "./textures";

const COL_ORDER: TaskStatus[] = ["todo", "in_progress", "blocked", "done"];

interface StickyVisual {
  mesh: THREE.Mesh;
  signature: string;
  targetPos: THREE.Vector3;
  baseTilt: number;
}

export class Kanban3D {
  private group = new THREE.Group();
  private visuals = new Map<string, StickyVisual>();
  private noteGeo = new THREE.BoxGeometry(0.47, 0.41, 0.014);

  constructor(scene: THREE.Scene) {
    scene.add(this.group);
  }

  getInteractableMeshes(): THREE.Object3D[] {
    return Array.from(this.visuals.values()).map((v) => v.mesh);
  }

  sync(tasks: TaskNote[], employees: Employee[]) {
    const empMap = new Map(employees.map((e) => [e.id, e]));
    const activeIds = new Set(tasks.map((t) => t.id));

    // Remove deleted notes
    for (const [id, vis] of this.visuals) {
      if (!activeIds.has(id)) {
        this.group.remove(vis.mesh);
        const mat = vis.mesh.material as THREE.MeshStandardMaterial;
        mat.map?.dispose();
        mat.dispose();
        this.visuals.delete(id);
      }
    }

    // Group by column
    const byCol: Record<TaskStatus, TaskNote[]> = {
      todo: [],
      in_progress: [],
      blocked: [],
      done: [],
    };
    for (const task of tasks) {
      byCol[task.status].push(task);
    }

    const colW = BOARD_POSITION.width / 4;
    const leftEdge = BOARD_POSITION.x - BOARD_POSITION.width / 2;
    const topEdge = BOARD_POSITION.y + BOARD_POSITION.height / 2 - 0.52;

    for (let c = 0; c < COL_ORDER.length; c++) {
      const status = COL_ORDER[c];
      const list = byCol[status];
      const colCenterX = leftEdge + colW * (c + 0.5);

      list.forEach((task, idx) => {
        const subCol = idx % 2;
        const row = Math.floor(idx / 2);
        const x = colCenterX + (subCol === 0 ? -0.26 : 0.26);
        const y = Math.max(BOARD_POSITION.y - 0.78, topEdge - 0.26 - row * 0.45);
        const z = BOARD_POSITION.z + 0.018 + (idx % 3) * 0.002;

        const assigneeName = task.assigneeId
          ? empMap.get(task.assigneeId)?.name.split(" ")[0] ?? "Team"
          : "Auto-Route";
        const signature = `${task.title}|${task.color}|${task.priority}|${assigneeName}|${task.status}`;

        let vis = this.visuals.get(task.id);
        if (!vis) {
          const tex = createStickyNoteTexture(task, assigneeName);
          const mat = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: 0.76,
            metalness: 0.02,
          });
          const mesh = new THREE.Mesh(this.noteGeo, mat);
          const tilt = (((task.id.charCodeAt(task.id.length - 1) % 7) - 3) / 3) * 0.055;
          mesh.rotation.z = tilt;
          mesh.position.set(x, y, z);
          mesh.castShadow = true;
          mesh.userData = {
            interactable: {
              kind: "board",
              taskId: task.id,
              label: `Post-it: ${task.title}`,
            },
          };
          this.group.add(mesh);
          vis = { mesh, signature, targetPos: new THREE.Vector3(x, y, z), baseTilt: tilt };
          this.visuals.set(task.id, vis);
        } else {
          vis.targetPos.set(x, y, z);
          if (vis.signature !== signature) {
            const mat = vis.mesh.material as THREE.MeshStandardMaterial;
            mat.map?.dispose();
            mat.map = createStickyNoteTexture(task, assigneeName);
            mat.needsUpdate = true;
            vis.signature = signature;
            vis.mesh.userData = {
              interactable: {
                kind: "board",
                taskId: task.id,
                label: `Post-it: ${task.title}`,
              },
            };
          }
        }
      });
    }
  }

  update(dt: number, elapsed: number) {
    const lerpAlpha = Math.min(1, dt * 7);
    for (const vis of this.visuals.values()) {
      vis.mesh.position.lerp(vis.targetPos, lerpAlpha);
      vis.mesh.rotation.z = vis.baseTilt + Math.sin(elapsed * 1.4 + vis.mesh.position.x) * 0.008;
    }
  }

  dispose() {
    for (const vis of this.visuals.values()) {
      const mat = vis.mesh.material as THREE.MeshStandardMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    this.noteGeo.dispose();
    this.visuals.clear();
  }
}
