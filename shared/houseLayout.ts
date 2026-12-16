import type { Vec2 } from "./types";

export interface AABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
  kind: "wall" | "glass_wall" | "desk" | "furniture" | "board_wall" | "planter";
}

export interface DeskSlot {
  index: number;
  label: string;
  zone: "engineering" | "product";
  deskCenter: Vec2;
  /** Facing angle in radians (0 = -Z north, PI/2 = -X west, -PI/2 = +X east, PI = +Z south) */
  facingYaw: number;
  seatPos: Vec2;
  standPos: Vec2;
}

export const HOUSE_BOUNDS = {
  minX: -12,
  maxX: 12,
  minZ: -9,
  maxZ: 9,
  ceilingY: 3.8,
} as const;

export const CEO_SPAWN: { x: number; z: number; yaw: number } = {
  x: 0,
  z: 3.6,
  yaw: 0, // facing North (-Z) directly toward the Kanban whiteboard
};

export const FRONT_DOOR_SPAWN: Vec2 = { x: 0, z: 7.4 };

export interface RoomBannerSpec {
  id: "verda" | "codex";
  title: string;
  subtitle: string;
  wingLabel: string;
  accentColor: string;
  x: number;
  y: number;
  z: number;
  width: number;
  height: number;
  hallFacing: "east" | "west";
}

export const BOARD_POSITION = {
  x: 0,
  y: 1.75,
  z: -3.22,
  width: 4.8,
  height: 2.1,
} as const;

export const ROOM_BANNERS: readonly RoomBannerSpec[] = [
  {
    id: "verda",
    title: "VERDA ROOM",
    subtitle: "VERDA INFERENCE",
    wingLabel: "WEST WING",
    accentColor: "#5ef7a8",
    x: -5.2,
    y: 3.07,
    z: -3.5,
    width: 2.56,
    height: 0.54,
    hallFacing: "east",
  },
  {
    id: "codex",
    title: "CODEX ROOM",
    subtitle: ">_ OPENAI CODEX",
    wingLabel: "EAST WING",
    accentColor: "#60a5fa",
    x: 5.2,
    y: 3.07,
    z: -3.5,
    width: 2.56,
    height: 0.54,
    hallFacing: "west",
  },
];

export const BOARD_STAND_POINTS: Vec2[] = [
  { x: -1.4, z: -1.6 },
  { x: -0.45, z: -1.55 },
  { x: 0.45, z: -1.55 },
  { x: 1.4, z: -1.6 },
];

export const LOUNGE_WAYPOINTS: Vec2[] = [
  { x: 1.6, z: 4.2 },
  { x: -2.0, z: 4.6 },
  { x: 6.4, z: -3.2 },
  { x: -6.2, z: -1.6 },
];

export const DESK_SLOTS: DeskSlot[] = [
  // Engineering Studio (West Wing)
  {
    index: 0,
    label: "Eng Lead Desk",
    zone: "engineering",
    deskCenter: { x: -8.8, z: -5.8 },
    facingYaw: -Math.PI / 2, // faces East (+X)
    seatPos: { x: -7.7, z: -5.8 },
    standPos: { x: -6.7, z: -5.8 },
  },
  {
    index: 1,
    label: "Frontend Station",
    zone: "engineering",
    deskCenter: { x: -10.2, z: -1.4 },
    facingYaw: -Math.PI / 2,
    seatPos: { x: -9.1, z: -1.4 },
    standPos: { x: -8.0, z: -1.4 },
  },
  {
    index: 2,
    label: "Systems Station",
    zone: "engineering",
    deskCenter: { x: -10.2, z: 2.6 },
    facingYaw: -Math.PI / 2,
    seatPos: { x: -9.1, z: 2.6 },
    standPos: { x: -8.0, z: 2.6 },
  },
  {
    index: 3,
    label: "Eng Station 4",
    zone: "engineering",
    deskCenter: { x: -10.2, z: 6.2 },
    facingYaw: -Math.PI / 2,
    seatPos: { x: -9.1, z: 6.2 },
    standPos: { x: -8.0, z: 6.2 },
  },
  // Product & Growth Wing (East Wing)
  {
    index: 4,
    label: "Product Lead Desk",
    zone: "product",
    deskCenter: { x: 10.2, z: -0.2 },
    facingYaw: Math.PI / 2, // faces West (-X)
    seatPos: { x: 9.1, z: -0.2 },
    standPos: { x: 8.0, z: -0.2 },
  },
  {
    index: 5,
    label: "Design Station",
    zone: "product",
    deskCenter: { x: 10.2, z: 3.2 },
    facingYaw: Math.PI / 2,
    seatPos: { x: 9.1, z: 3.2 },
    standPos: { x: 8.0, z: 3.2 },
  },
  {
    index: 6,
    label: "Growth Station",
    zone: "product",
    deskCenter: { x: 10.2, z: 6.4 },
    facingYaw: Math.PI / 2,
    seatPos: { x: 9.1, z: 6.4 },
    standPos: { x: 8.0, z: 6.4 },
  },
  {
    index: 7,
    label: "Flex Station",
    zone: "engineering",
    deskCenter: { x: -6.8, z: 6.8 },
    facingYaw: 0, // faces North (-Z)
    seatPos: { x: -6.8, z: 5.7 },
    standPos: { x: -6.8, z: 4.8 },
  },
];

export function buildHouseColliders(): AABB[] {
  const wallT = 0.28;
  const colliders: AABB[] = [
    // Outer perimeter walls
    { id: "wall-north", minX: -12.14, maxX: 12.14, minZ: -9.14, maxZ: -8.86, height: 3.8, kind: "glass_wall" },
    { id: "wall-south", minX: -12.14, maxX: 12.14, minZ: 8.86, maxZ: 9.14, height: 3.8, kind: "wall" },
    { id: "wall-west", minX: -12.14, maxX: -11.86, minZ: -9.14, maxZ: 9.14, height: 3.8, kind: "wall" },
    { id: "wall-east", minX: 11.86, maxX: 12.14, minZ: -9.14, maxZ: 9.14, height: 3.8, kind: "wall" },

    // Central Kanban board architectural feature wall (leaves 2.8m walkways left & right)
    { id: "board-wall", minX: -2.9, maxX: 2.9, minZ: -3.55, maxZ: -3.28, height: 3.1, kind: "board_wall" },

    // West Engineering glass partition (x = -5.2) with two wide 3.0m doorways: z[-5.0..-2.0] and z[1.4..4.4]
    { id: "part-west-north", minX: -5.32, maxX: -5.08, minZ: -9.0, maxZ: -5.0, height: 3.8, kind: "glass_wall" },
    { id: "part-west-mid", minX: -5.32, maxX: -5.08, minZ: -2.0, maxZ: 1.4, height: 3.8, kind: "glass_wall" },
    { id: "part-west-south", minX: -5.32, maxX: -5.08, minZ: 4.4, maxZ: 9.0, height: 3.8, kind: "glass_wall" },

    // East Product/Conference glass partition (x = 5.2) with two wide 3.0m doorways: z[-5.0..-2.0] and z[1.4..4.4]
    { id: "part-east-north", minX: 5.08, maxX: 5.32, minZ: -9.0, maxZ: -5.0, height: 3.8, kind: "glass_wall" },
    { id: "part-east-mid", minX: 5.08, maxX: 5.32, minZ: -2.0, maxZ: 1.4, height: 3.8, kind: "glass_wall" },
    { id: "part-east-south", minX: 5.08, maxX: 5.32, minZ: 4.4, maxZ: 9.0, height: 3.8, kind: "glass_wall" },

    // CEO executive desk (North nook behind board wall)
    { id: "ceo-desk", minX: -1.35, maxX: 1.35, minZ: -7.1, maxZ: -6.15, height: 0.82, kind: "furniture" },

    // Conference table (North-East zone)
    { id: "conf-table", minX: 7.2, maxX: 10.2, minZ: -6.2, maxZ: -4.6, height: 0.78, kind: "furniture" },

    // Lounge sofa & coffee table (South-East entry lounge)
    { id: "lounge-sofa", minX: 2.1, maxX: 4.3, minZ: 6.4, maxZ: 7.45, height: 0.85, kind: "furniture" },
    { id: "lounge-table", minX: 2.5, maxX: 3.9, minZ: 5.15, maxZ: 5.85, height: 0.45, kind: "furniture" },

    // Espresso bar (South-West entry nook)
    { id: "espresso-bar", minX: -4.3, maxX: -2.0, minZ: 7.4, maxZ: 8.35, height: 1.05, kind: "furniture" },

    // Planters beside the task board and in the office corners
    { id: "board-plant-left", minX: -2.93, maxX: -2.37, minZ: -3.23, maxZ: -2.67, height: 1.7, kind: "planter" },
    { id: "board-plant-right", minX: 2.37, maxX: 2.93, minZ: -3.23, maxZ: -2.67, height: 1.7, kind: "planter" },
    { id: "planter-nw", minX: -4.75, maxX: -4.05, minZ: -8.65, maxZ: -7.95, height: 1.6, kind: "planter" },
    { id: "planter-ne", minX: 4.05, maxX: 4.75, minZ: -8.65, maxZ: -7.95, height: 1.6, kind: "planter" },
    { id: "planter-sw", minX: -11.65, maxX: -10.95, minZ: -8.65, maxZ: -7.95, height: 1.6, kind: "planter" },
    { id: "planter-se", minX: 10.95, maxX: 11.65, minZ: -8.65, maxZ: -7.95, height: 1.6, kind: "planter" },
  ];

  // Add employee workstation desk colliders (orientations match DESK_SLOTS)
  for (const slot of DESK_SLOTS) {
    const isHorizontal = Math.abs(slot.facingYaw) < 0.1 || Math.abs(slot.facingYaw - Math.PI) < 0.1;
    const halfX = isHorizontal ? 0.92 : 0.48;
    const halfZ = isHorizontal ? 0.48 : 0.92;
    colliders.push({
      id: `desk-${slot.index}`,
      minX: slot.deskCenter.x - halfX,
      maxX: slot.deskCenter.x + halfX,
      minZ: slot.deskCenter.z - halfZ,
      maxZ: slot.deskCenter.z + halfZ,
      height: 0.78,
      kind: "desk",
    });
  }

  void wallT;
  return colliders;
}

export const HOUSE_COLLIDERS: AABB[] = buildHouseColliders();
