import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export function createAvatarHead(skin: THREE.Material, hair: THREE.Material) {
  const head = new THREE.Mesh(new RoundedBoxGeometry(0.47, 0.46, 0.44, 3, 0.17), skin);
  head.position.y = 1.46;
  head.castShadow = true;

  const cap = new THREE.Mesh(new RoundedBoxGeometry(0.51, 0.24, 0.48, 3, 0.11), hair);
  cap.position.set(0, 0.15, 0.01);
  cap.rotation.z = -0.07;
  head.add(cap);
  const fringe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), hair);
  fringe.scale.set(1.45, 0.68, 0.84);
  fringe.position.set(0.08, 0.085, -0.18);
  fringe.rotation.z = -0.26;
  head.add(fringe);

  const ink = new THREE.MeshBasicMaterial({ color: "#17142b" });
  const glint = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 8), skin);
    ear.position.set(side * 0.22, -0.04, 0);
    head.add(ear);
    const eye = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.028, 4, 8), ink);
    eye.position.set(side * 0.085, -0.045, -0.216);
    const highlight = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), glint);
    highlight.position.set(0.006, 0.014, -0.025);
    eye.add(highlight);
    head.add(eye);
  }
  const smile = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.008, 6, 12, 2), ink);
  smile.rotation.z = -Math.PI / 2 - 1;
  smile.position.set(0, -0.082, -0.212);
  head.add(smile);
  return head;
}

export function addAvatarExtremities(
  arms: THREE.Object3D[],
  legs: THREE.Object3D[],
  skin: THREE.Material,
  shoes: THREE.Material
) {
  for (const arm of arms) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.076, 12, 8), skin);
    hand.position.y = -0.25;
    arm.add(hand);
  }
  for (const leg of legs) {
    const shoe = new THREE.Mesh(new RoundedBoxGeometry(0.18, 0.12, 0.28, 2, 0.05), shoes);
    shoe.position.set(0, -0.27, -0.042);
    leg.add(shoe);
  }
}
