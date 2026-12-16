import * as THREE from "three";
import type { ActiveModel } from "../../shared/types";

const TABLE_CENTER = { x: 8.7, y: 0.8, z: -5.4 };

interface PlaqueVisual {
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  signature: string;
}

function createPlaqueTexture(model: ActiveModel): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 320;
  canvas.height = 176;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#121822";
  ctx.fillRect(0, 0, 320, 176);

  // Colored accent header strip
  ctx.fillStyle = model.accentColor || "#e8a848";
  ctx.fillRect(0, 0, 320, 22);

  // Provider pill
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.beginPath();
  ctx.roundRect(18, 36, 114, 28, 14);
  ctx.fill();

  ctx.fillStyle = model.accentColor || "#e8a848";
  ctx.font = "700 15px 'IBM Plex Mono', monospace";
  ctx.fillText(model.provider.toUpperCase(), 32, 55);

  // Model label
  ctx.fillStyle = "#f4efe6";
  ctx.font = "700 28px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText(model.label.slice(0, 18), 18, 108);

  // Raw model ID
  ctx.fillStyle = "#9fb0c7";
  ctx.font = "500 16px 'IBM Plex Mono', monospace";
  ctx.fillText(model.modelId.slice(0, 26), 18, 142);

  // Subtle border
  ctx.strokeStyle = model.accentColor || "#e8a848";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 316, 172);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTableHeaderTexture(modelCount: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 480;
  canvas.height = 104;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 480, 104);

  ctx.fillStyle = "rgba(16, 22, 32, 0.88)";
  ctx.beginPath();
  ctx.roundRect(12, 12, 456, 80, 18);
  ctx.fill();
  ctx.strokeStyle = "#e8a848";
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = "#f4efe6";
  ctx.font = "700 25px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.fillText("MODEL TABLE  ·  [E] EDIT", 34, 48);

  ctx.fillStyle = "#e8a848";
  ctx.font = "600 17px 'IBM Plex Mono', monospace";
  ctx.fillText(`${modelCount} ACTIVE MODEL${modelCount === 1 ? "" : "S"} ON TABLE`, 34, 76);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class ModelTable3D {
  private group = new THREE.Group();
  private plaques = new Map<string, PlaqueVisual>();
  private headerSprite: THREE.Sprite;
  private lastCount = -1;

  constructor(scene: THREE.Scene) {
    const headerMat = new THREE.SpriteMaterial({
      map: createTableHeaderTexture(2),
      transparent: true,
      depthWrite: false,
    });
    this.headerSprite = new THREE.Sprite(headerMat);
    this.headerSprite.scale.set(1.9, 0.42, 1);
    this.headerSprite.position.set(TABLE_CENTER.x, 1.88, TABLE_CENTER.z);
    this.group.add(this.headerSprite);

    scene.add(this.group);
  }

  getInteractableMeshes(): THREE.Object3D[] {
    return Array.from(this.plaques.values()).map((p) => p.hitMesh);
  }

  sync(models: ActiveModel[]) {
    if (models.length !== this.lastCount) {
      this.lastCount = models.length;
      const mat = this.headerSprite.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.map = createTableHeaderTexture(models.length);
      mat.needsUpdate = true;
    }

    const liveIds = new Set(models.map((m) => m.id));
    for (const [id, vis] of this.plaques) {
      if (!liveIds.has(id)) {
        this.group.remove(vis.group);
        this.plaques.delete(id);
      }
    }

    const count = Math.max(1, models.length);
    const span = Math.min(2.3, (count - 1) * 0.72);
    const startX = TABLE_CENTER.x - span / 2;

    models.forEach((model, idx) => {
      const x = count === 1 ? TABLE_CENTER.x : startX + (span * idx) / (count - 1);
      const z = TABLE_CENTER.z + (idx % 2 === 0 ? 0.14 : -0.14);
      const sig = `${model.label}|${model.provider}|${model.modelId}|${model.accentColor}`;

      let vis = this.plaques.get(model.id);
      if (!vis) {
        const plaqueGroup = new THREE.Group();

        // Angled brushed steel dock
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(0.56, 0.04, 0.18),
          new THREE.MeshStandardMaterial({ color: "#232a36", roughness: 0.4, metalness: 0.7 })
        );
        base.position.y = 0.02;
        plaqueGroup.add(base);

        // Glowing model display card
        const cardTex = createPlaqueTexture(model);
        const cardMat = new THREE.MeshBasicMaterial({ map: cardTex });
        const card = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.3, 0.022), cardMat);
        card.position.set(0, 0.18, 0);
        card.rotation.x = -0.22;
        card.userData = {
          interactable: {
            kind: "model_table",
            label: "Model Table — Add / Remove Models",
          },
        };
        plaqueGroup.add(card);

        plaqueGroup.position.set(x, TABLE_CENTER.y, z);
        this.group.add(plaqueGroup);
        vis = { group: plaqueGroup, hitMesh: card, signature: sig };
        this.plaques.set(model.id, vis);
      } else {
        vis.group.position.set(x, TABLE_CENTER.y, z);
        if (vis.signature !== sig) {
          const mat = vis.hitMesh.material as THREE.MeshBasicMaterial;
          mat.map?.dispose();
          mat.map = createPlaqueTexture(model);
          mat.needsUpdate = true;
          vis.signature = sig;
        }
      }
    });
  }

  update(elapsed: number) {
    this.headerSprite.position.y = 1.88 + Math.sin(elapsed * 2.2) * 0.04;
  }

  dispose() {
    for (const vis of this.plaques.values()) {
      const mat = vis.hitMesh.material as THREE.MeshBasicMaterial;
      mat.map?.dispose();
      mat.dispose();
    }
    const hMat = this.headerSprite.material as THREE.SpriteMaterial;
    hMat.map?.dispose();
    hMat.dispose();
    this.plaques.clear();
  }
}
