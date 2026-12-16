import * as THREE from "three";
import type { Vec2 } from "../../shared/types";

interface ActiveRing {
  mesh: THREE.Mesh;
  age: number;
  maxAge: number;
  maxRadius: number;
}

export class ShoutEffects {
  private rings: ActiveRing[] = [];
  private baseGeo = new THREE.RingGeometry(0.84, 1.0, 48);

  constructor(private scene: THREE.Scene) {}

  spawn(origin: Vec2, mode: "shout" | "proximity") {
    const count = mode === "shout" ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: mode === "shout" ? "#f59e0b" : "#38bdf8",
        transparent: true,
        opacity: 0.75,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.baseGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(origin.x, 0.14 + i * 0.12, origin.z);
      mesh.scale.setScalar(0.3);
      this.scene.add(mesh);

      this.rings.push({
        mesh,
        age: -i * 0.14,
        maxAge: mode === "shout" ? 1.55 : 0.9,
        maxRadius: mode === "shout" ? 14.0 : 4.2,
      });
    }
  }

  update(dt: number) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += dt;
      if (r.age < 0) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.visible = true;
      const t = r.age / r.maxAge;
      if (t >= 1) {
        this.scene.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const radius = 0.35 + ease * r.maxRadius;
      r.mesh.scale.setScalar(radius);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.72;
    }
  }

  dispose() {
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
    }
    this.rings = [];
    this.baseGeo.dispose();
  }
}
