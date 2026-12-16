import * as THREE from "three";
import { BOARD_POSITION, DESK_SLOTS, HOUSE_BOUNDS, ROOM_BANNERS } from "../../shared/houseLayout";
import {
  createKanbanBoardTexture,
  createMonitorTexture,
  createLobbyRugTexture,
  createOakFloorTexture,
  createPlasterWallTexture,
  createRoomBannerTexture,
  createRugTexture,
} from "./textures";

export interface BuiltHouse {
  boardMesh: THREE.Mesh;
  monitorScreens: Map<number, THREE.Mesh>;
  interactables: THREE.Object3D[];
}

export function buildHouseScene(scene: THREE.Scene): BuiltHouse {
  const interactables: THREE.Object3D[] = [];
  const monitorScreens = new Map<number, THREE.Mesh>();

  // 1. Daylight sky & subtle atmosphere
  scene.background = new THREE.Color("#80dfff");
  scene.fog = new THREE.FogExp2("#b2dafc", 0.023);

  // Lighting: Warm architectural daylight + subtle ceiling fills
  const hemi = new THREE.HemisphereLight("#fff9ec", "#b3bcea", 2.0);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight("#ffe4ac", 2.35);
  sun.position.set(12, 17, -8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -16;
  sun.shadow.camera.right = 16;
  sun.shadow.camera.top = 14;
  sun.shadow.camera.bottom = -14;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 48;
  sun.shadow.bias = -0.0005;
  scene.add(sun);

  // Warm interior pendant fill lights
  const interiorLights: Array<[number, number, number, number]> = [
    [0, 3.2, -1.0, 1.3], // illuminating the Kanban board
    [-8.2, 3.2, 0.5, 0.95], // Engineering studio
    [8.2, 3.2, 0.5, 0.95], // Product & conference wing
    [0, 3.2, 5.2, 0.85], // Entry lounge
  ];
  for (const [lx, ly, lz, intensity] of interiorLights) {
    const pt = new THREE.PointLight("#ffe9c9", intensity, 16, 1.6);
    pt.position.set(lx, ly, lz);
    scene.add(pt);
  }

  // Materials
  const floorMat = new THREE.MeshStandardMaterial({
    map: createOakFloorTexture(),
    roughness: 0.62,
    metalness: 0.04,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    map: createPlasterWallTexture(),
    roughness: 0.88,
    metalness: 0.02,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    color: "#343052",
    roughness: 0.55,
    metalness: 0.06,
  });
  const walnutMat = new THREE.MeshStandardMaterial({
    color: "#a45432",
    roughness: 0.48,
    metalness: 0.06,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: "#293252",
    roughness: 0.35,
    metalness: 0.24,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: "#ffad25",
    roughness: 0.28,
    metalness: 0.15,
  });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: "#d9eef5",
    transparent: true,
    opacity: 0.12,
    roughness: 0.08,
    metalness: 0.05,
    depthWrite: false,
  });
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: "#f7eee2",
    roughness: 0.92,
  });

  // 2. Floor & Ceiling
  const houseW = HOUSE_BOUNDS.maxX - HOUSE_BOUNDS.minX;
  const houseD = HOUSE_BOUNDS.maxZ - HOUSE_BOUNDS.minZ;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(houseW, houseD), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(houseW, houseD), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = HOUSE_BOUNDS.ceilingY;
  scene.add(ceiling);

  // Painted ceiling beams
  for (let z = -7; z <= 7; z += 3.5) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(houseW - 0.2, 0.22, 0.18), darkWoodMat);
    beam.position.set(0, HOUSE_BOUNDS.ceilingY - 0.11, z);
    beam.castShadow = true;
    scene.add(beam);
  }

  // Hanging brass pendant lamps
  const pendantPositions: Array<[number, number]> = [
    [-1.4, -1.6],
    [1.4, -1.6],
    [-8.0, -3.4],
    [-8.0, 2.2],
    [8.4, -5.2],
    [8.4, 2.6],
    [-2.8, 5.8],
    [2.8, 5.8],
  ];
  for (const [px, pz] of pendantPositions) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.56, 8), steelMat);
    rod.position.set(px, HOUSE_BOUNDS.ceilingY - 0.28, pz);
    scene.add(rod);

    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.24, 12, 1, true), brassMat);
    shade.position.set(px, HOUSE_BOUNDS.ceilingY - 0.58, pz);
    scene.add(shade);

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 12, 12),
      new THREE.MeshBasicMaterial({ color: "#fff2cc" })
    );
    bulb.position.set(px, HOUSE_BOUNDS.ceilingY - 0.64, pz);
    scene.add(bulb);
  }

  // 3. Outer Walls & Panoramic North Glass Curtain Wall
  const H = HOUSE_BOUNDS.ceilingY;
  // South wall with grand oak entrance door
  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    castShadow = true
  ) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };

  // South wall (solid + front door trim)
  addBox(houseW + 0.3, H, 0.28, 0, H / 2, 9.0, wallMat);
  // Front door frame & oak double doors
  addBox(2.2, 2.65, 0.34, 0, 1.325, 8.95, darkWoodMat);
  addBox(0.95, 2.48, 0.36, -0.5, 1.24, 8.94, walnutMat);
  addBox(0.95, 2.48, 0.36, 0.5, 1.24, 8.94, walnutMat);
  addBox(0.05, 0.42, 0.42, -0.1, 1.15, 8.92, brassMat, false);
  addBox(0.05, 0.42, 0.42, 0.1, 1.15, 8.92, brassMat, false);

  // West & East walls with large recessed windows
  addBox(0.28, H, 5.2, -12.0, H / 2, -6.4, wallMat);
  addBox(0.28, H, 6.2, -12.0, H / 2, 5.9, wallMat);
  addBox(0.28, 0.85, 6.6, -12.0, 0.425, -0.5, wallMat);
  addBox(0.28, 0.55, 6.6, -12.0, H - 0.275, -0.5, wallMat);
  addBox(0.08, H - 1.4, 6.6, -12.0, 2.05, -0.5, glassMat, false);

  addBox(0.28, H, 5.2, 12.0, H / 2, -6.4, wallMat);
  addBox(0.28, H, 6.2, 12.0, H / 2, 5.9, wallMat);
  addBox(0.28, 0.85, 6.6, 12.0, 0.425, -0.5, wallMat);
  addBox(0.28, 0.55, 6.6, 12.0, H - 0.275, -0.5, wallMat);
  addBox(0.08, H - 1.4, 6.6, 12.0, 2.05, -0.5, glassMat, false);

  // North panoramic glass wall + architectural black steel mullions
  addBox(houseW + 0.3, 0.32, 0.3, 0, 0.16, -9.0, steelMat);
  addBox(houseW + 0.3, 0.35, 0.3, 0, H - 0.175, -9.0, steelMat);
  addBox(houseW, H - 0.67, 0.08, 0, H / 2, -9.0, glassMat, false);
  for (let mx = -12; mx <= 12; mx += 3) {
    addBox(0.14, H, 0.22, mx, H / 2, -9.0, steelMat);
  }

  // 4. Exterior Courtyard Deck, Garden Trees & Horizon Skyline (visible through panoramic glass!)
  const lawn = new THREE.Mesh(
    new THREE.PlaneGeometry(140, 140),
    new THREE.MeshStandardMaterial({ color: "#71bd79", roughness: 0.95 })
  );
  lawn.rotation.x = -Math.PI / 2;
  lawn.position.y = -0.08;
  scene.add(lawn);

  const deck = addBox(28, 0.12, 8.0, 0, -0.04, -13.1, darkWoodMat, false);
  deck.receiveShadow = true;

  // Stylized courtyard cypress/olive trees outside the windows
  const trunkMat = new THREE.MeshStandardMaterial({ color: "#5b4230", roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: "#20ad83", roughness: 0.85 });
  const treeCoords: Array<[number, number, number]> = [
    [-11, -14.5, 1.3],
    [-6.5, -16.8, 1.6],
    [0.5, -17.5, 1.4],
    [7.2, -16.2, 1.5],
    [12.5, -14.0, 1.25],
    [-16.5, -2.0, 1.35],
    [16.5, -1.5, 1.4],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * sc, 0.25 * sc, 2.2 * sc, 8), trunkMat);
    trunk.position.set(tx, 1.1 * sc, tz);
    scene.add(trunk);
    const canopy = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45 * sc, 1), leafMat);
    canopy.position.set(tx, 2.9 * sc, tz);
    scene.add(canopy);
  }

  // Distant architectural silhouettes
  const skylineMat = new THREE.MeshStandardMaterial({ color: "#716ec1", roughness: 0.9 });
  const buildings: Array<[number, number, number, number, number]> = [
    [-26, -42, 7, 14, 7],
    [-15, -46, 9, 20, 8],
    [-3, -48, 8, 16, 7],
    [11, -44, 10, 22, 8],
    [24, -40, 8, 13, 7],
  ];
  for (const [bx, bz, bw, bh, bd] of buildings) {
    addBox(bw, bh, bd, bx, bh / 2 - 0.1, bz, skylineMat, false);
  }

  // 5. Interior Glass-and-Steel Partitions (matching HOUSE_COLLIDERS doorways!)
  const addGlassPartition = (x: number, zMin: number, zMax: number) => {
    const len = zMax - zMin;
    const cz = (zMin + zMax) / 2;
    addBox(0.14, 0.18, len, x, 0.09, cz, steelMat);
    addBox(0.14, 0.18, len, x, H - 0.09, cz, steelMat);
    addBox(0.14, H, 0.12, x, H / 2, zMin + 0.06, steelMat);
    addBox(0.14, H, 0.12, x, H / 2, zMax - 0.06, steelMat);
    addBox(0.06, H - 0.36, len - 0.12, x, H / 2, cz, glassMat, false);
  };

  for (const px of [-5.2, 5.2]) {
    addGlassPartition(px, -9.0, -5.0);
    addGlassPartition(px, -2.0, 1.4);
    addGlassPartition(px, 4.4, 9.0);
    // Doorway transom beams
    addBox(0.14, 0.4, 3.0, px, H - 0.2, -3.5, steelMat);
    addBox(0.14, 0.4, 3.0, px, H - 0.2, 2.9, steelMat);
  }

  // Room Banners facing each other across the central hall (Verda Room & Codex Room)
  for (const banner of ROOM_BANNERS) {
    const frameDepth = 0.08;
    addBox(frameDepth, banner.height, banner.width, banner.x, banner.y, banner.z, steelMat);

    const accentMat = new THREE.MeshStandardMaterial({
      color: banner.accentColor,
      emissive: banner.accentColor,
      emissiveIntensity: 0.75,
      roughness: 0.25,
      metalness: 0.2,
    });
    const topEdgeY = banner.y + banner.height / 2;
    const bottomEdgeY = banner.y - banner.height / 2;
    addBox(frameDepth + 0.012, 0.022, banner.width + 0.02, banner.x, topEdgeY + 0.008, banner.z, accentMat, false);
    addBox(frameDepth + 0.012, 0.018, banner.width + 0.02, banner.x, bottomEdgeY - 0.006, banner.z, accentMat, false);

    // Brass suspension rods anchored into the doorway transom beam
    const transomBottomY = H - 0.4;
    const rodLen = Math.max(0.08, transomBottomY - topEdgeY + 0.04);
    for (const zOff of [-banner.width * 0.36, banner.width * 0.36]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, rodLen, 8), brassMat);
      rod.position.set(banner.x, topEdgeY + rodLen / 2 - 0.01, banner.z + zOff);
      scene.add(rod);

      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 10), brassMat);
      collar.position.set(banner.x, topEdgeY + 0.022, banner.z + zOff);
      scene.add(collar);
    }

    const bannerTex = createRoomBannerTexture(banner);
    const faceMat = new THREE.MeshBasicMaterial({
      map: bannerTex,
      toneMapped: false,
    });
    const faceGeo = new THREE.PlaneGeometry(banner.width - 0.1, banner.height - 0.08);

    // East-facing (+X) and West-facing (-X) banner faces so both hall and room sides read left-to-right
    const eastFace = new THREE.Mesh(faceGeo, faceMat);
    eastFace.position.set(banner.x + frameDepth / 2 + 0.003, banner.y, banner.z);
    eastFace.rotation.y = Math.PI / 2;
    scene.add(eastFace);

    const westFace = new THREE.Mesh(faceGeo, faceMat);
    westFace.position.set(banner.x - frameDepth / 2 - 0.003, banner.y, banner.z);
    westFace.rotation.y = -Math.PI / 2;
    scene.add(westFace);
  }

  // 6. Central Kanban Board Feature Wall + 3D Whiteboard
  addBox(5.8, 3.1, 0.26, 0, 1.55, -3.41, darkWoodMat);
  const rug = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 5),
    new THREE.MeshStandardMaterial({ map: createLobbyRugTexture(), alphaTest: 0.5 })
  );
  rug.position.set(0, 0.012, -0.3);
  rug.rotation.x = -Math.PI / 2;
  rug.receiveShadow = true;
  scene.add(rug);

  const enamel = new THREE.MeshStandardMaterial({ color: "#117b91", roughness: 0.48 });
  const lightStrip = new THREE.MeshBasicMaterial({ color: "#fff1a1", toneMapped: false });
  addBox(5.9, 0.16, 0.45, 0, 3.08, -3.4, enamel);
  addBox(5.84, 0.048, 0.04, 0, 3.06, -3.16, lightStrip, false);
  addBox(5.82, 0.22, 0.42, 0, 0.11, -3.4, enamel);
  for (const side of [-1, 1]) {
    addBox(0.35, 2.8, 0.4, side * 2.7, 1.61, -3.4, enamel);
    for (const y of [0.48, 1.1, 1.72, 2.34, 2.82]) {
      const diamond = addBox(0.13, 0.13, 0.04, side * 2.7, y, -3.18, lightStrip, false);
      diamond.rotation.z = Math.PI / 4;
    }
  }
  // Brass frame around board
  addBox(BOARD_POSITION.width + 0.18, BOARD_POSITION.height + 0.18, 0.06, BOARD_POSITION.x, BOARD_POSITION.y, BOARD_POSITION.z - 0.04, brassMat);
  // Marker tray along bottom of board
  addBox(BOARD_POSITION.width, 0.07, 0.18, BOARD_POSITION.x, BOARD_POSITION.y - BOARD_POSITION.height / 2 - 0.05, BOARD_POSITION.z + 0.06, brassMat);

  const boardTex = createKanbanBoardTexture();
  const boardMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(BOARD_POSITION.width, BOARD_POSITION.height),
    new THREE.MeshBasicMaterial({ map: boardTex, toneMapped: false })
  );
  boardMesh.position.set(BOARD_POSITION.x, BOARD_POSITION.y, BOARD_POSITION.z);
  boardMesh.userData = { interactable: { kind: "board", label: "Task Board" } };
  scene.add(boardMesh);
  interactables.push(boardMesh);

  // 7. CEO Executive Nook (North-Center behind Board Wall)
  const ceoRug = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.4), new THREE.MeshStandardMaterial({ map: createRugTexture("#2f6f6d"), roughness: 0.92 }));
  ceoRug.rotation.x = -Math.PI / 2;
  ceoRug.position.set(0, 0.01, -6.6);
  ceoRug.receiveShadow = true;
  scene.add(ceoRug);

  // Executive Walnut Desk (also opens the Model Table)
  const ceoDeskTop = addBox(2.6, 0.09, 0.9, 0, 0.78, -6.62, walnutMat);
  ceoDeskTop.userData = {
    interactable: { kind: "model_table", label: "CEO Table — Add / Remove Active Models" },
  };
  interactables.push(ceoDeskTop);
  addBox(0.12, 0.74, 0.82, -1.16, 0.37, -6.62, steelMat);
  addBox(0.12, 0.74, 0.82, 1.16, 0.37, -6.62, steelMat);
  // Executive laptop
  addBox(0.42, 0.02, 0.28, 0, 0.835, -6.58, steelMat);
  const ceoScreen = addBox(0.42, 0.26, 0.02, 0, 0.96, -6.71, steelMat);
  ceoScreen.rotation.x = -0.18;

  // 8. Conference / Model Roster Table (North-East, interactable with [E])
  const confTop = addBox(3.0, 0.08, 1.5, 8.7, 0.76, -5.4, walnutMat);
  confTop.userData = {
    interactable: { kind: "model_table", label: "Model Table — Add / Remove Active Models" },
  };
  interactables.push(confTop);
  addBox(0.14, 0.74, 0.14, 7.5, 0.37, -6.0, steelMat);
  addBox(0.14, 0.74, 0.14, 9.9, 0.37, -6.0, steelMat);
  addBox(0.14, 0.74, 0.14, 7.5, 0.37, -4.8, steelMat);
  addBox(0.14, 0.74, 0.14, 9.9, 0.37, -4.8, steelMat);

  // 9. Founder Lounge (South-East) + Espresso Bar (South-West)
  const loungeRug = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 3.6),
    new THREE.MeshStandardMaterial({ map: createRugTexture("#c85a32"), roughness: 0.95 })
  );
  loungeRug.rotation.x = -Math.PI / 2;
  loungeRug.position.set(3.2, 0.01, 6.0);
  loungeRug.receiveShadow = true;
  scene.add(loungeRug);

  const sofaMat = new THREE.MeshStandardMaterial({ color: "#3373b3", roughness: 0.86 });
  addBox(2.2, 0.38, 0.95, 3.2, 0.24, 6.92, sofaMat);
  addBox(2.2, 0.56, 0.22, 3.2, 0.62, 7.3, sofaMat);
  addBox(0.22, 0.48, 0.95, 2.2, 0.46, 6.92, sofaMat);
  addBox(0.22, 0.48, 0.95, 4.2, 0.46, 6.92, sofaMat);
  // Coffee table
  addBox(1.35, 0.07, 0.66, 3.2, 0.42, 5.5, walnutMat);
  addBox(0.06, 0.4, 0.06, 2.65, 0.2, 5.26, steelMat);
  addBox(0.06, 0.4, 0.06, 3.75, 0.2, 5.26, steelMat);
  addBox(0.06, 0.4, 0.06, 2.65, 0.2, 5.74, steelMat);
  addBox(0.06, 0.4, 0.06, 3.75, 0.2, 5.74, steelMat);

  // Espresso Bar counter
  addBox(2.2, 1.0, 0.85, -3.15, 0.5, 7.88, darkWoodMat);
  addBox(2.3, 0.07, 0.95, -3.15, 1.02, 7.88, new THREE.MeshStandardMaterial({ color: "#f1ede4", roughness: 0.3 }));
  // Espresso machine
  addBox(0.45, 0.42, 0.36, -3.55, 1.26, 7.95, steelMat);
  addBox(0.42, 0.08, 0.14, -3.55, 1.44, 7.82, brassMat);

  // 10. Potted Fiddle-Leaf Fig Planters
  const potMat = new THREE.MeshStandardMaterial({ color: "#ff7948", roughness: 0.82 });
  const plantLeafMat = new THREE.MeshStandardMaterial({ color: "#10a876", roughness: 0.72 });
  const planters: Array<[number, number]> = [
    [-2.65, -2.95],
    [2.65, -2.95],
    [-4.4, -8.3],
    [4.4, -8.3],
    [-11.3, -8.3],
    [11.3, -8.3],
  ];
  for (const [px, pz] of planters) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.52, 12), potMat);
    pot.position.set(px, 0.26, pz);
    pot.castShadow = true;
    scene.add(pot);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.95, 8), trunkMat);
    stem.position.set(px, 0.82, pz);
    scene.add(stem);

    for (let k = 0; k < 5; k++) {
      const ang = (k / 5) * Math.PI * 2;
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28, 0), plantLeafMat);
      puff.position.set(px + Math.cos(ang) * 0.18, 1.28 + (k % 2) * 0.22, pz + Math.sin(ang) * 0.18);
      puff.castShadow = true;
      scene.add(puff);
    }
  }

  // 11. Employee Workstations (Desks, Chairs, Dual Monitors)
  const chairMat = new THREE.MeshStandardMaterial({ color: "#28313c", roughness: 0.72 });
  const idleMonitorTex = createMonitorTexture(false);

  for (const slot of DESK_SLOTS) {
    const group = new THREE.Group();
    group.position.set(slot.deskCenter.x, 0, slot.deskCenter.z);
    group.rotation.y = slot.facingYaw;

    // Tabletop (local X is width 1.75m, local Z is depth 0.88m; -Z is front facing)
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.07, 0.88), walnutMat);
    top.position.set(0, 0.74, 0);
    top.castShadow = true;
    top.receiveShadow = true;
    group.add(top);

    // Steel legs
    for (const lx of [-0.78, 0.78]) {
      for (const lz of [-0.36, 0.36]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), steelMat);
        leg.position.set(lx, 0.36, lz);
        leg.castShadow = true;
        group.add(leg);
      }
    }

    // Monitor stand + glowing wide display facing toward the employee seat (local -Z)
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), steelMat);
    stand.position.set(0, 0.88, 0.18);
    group.add(stand);

    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.04), steelMat);
    bezel.position.set(0, 1.1, 0.18);
    bezel.castShadow = true;
    bezel.userData = { interactable: { kind: "desk", deskIndex: slot.index, label: `${slot.label} Monitor` } };
    group.add(bezel);
    interactables.push(bezel);

    const screen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.42),
      new THREE.MeshBasicMaterial({ map: idleMonitorTex })
    );
    screen.position.set(0, 1.1, 0.158);
    screen.rotation.y = Math.PI;
    group.add(screen);
    monitorScreens.set(slot.index, screen);

    // Keyboard & mouse
    const kb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.02, 0.14), steelMat);
    kb.position.set(-0.05, 0.785, -0.14);
    group.add(kb);

    // Desk chair positioned at seat offset (local -Z)
    const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.08, 0.48), chairMat);
    chairSeat.position.set(0, 0.46, -0.95);
    chairSeat.castShadow = true;
    group.add(chairSeat);

    const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.52, 0.07), chairMat);
    chairBack.position.set(0, 0.74, -1.18);
    chairBack.castShadow = true;
    group.add(chairBack);

    const chairBase = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.24, 0.44, 8), steelMat);
    chairBase.position.set(0, 0.22, -0.95);
    group.add(chairBase);

    scene.add(group);
  }

  return { boardMesh, monitorScreens, interactables };
}
