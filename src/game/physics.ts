import { HOUSE_BOUNDS, type AABB } from "../../shared/houseLayout";
import type { Vec2 } from "../../shared/types";

/**
 * Resolves a 2D circle against all AABB colliders with smooth wall sliding.
 */
export function resolveCircleColliders(
  x: number,
  z: number,
  radius: number,
  colliders: readonly AABB[]
): Vec2 {
  let rx = Math.max(HOUSE_BOUNDS.minX + radius + 0.15, Math.min(HOUSE_BOUNDS.maxX - radius - 0.15, x));
  let rz = Math.max(HOUSE_BOUNDS.minZ + radius + 0.15, Math.min(HOUSE_BOUNDS.maxZ - radius - 0.15, z));

  for (let pass = 0; pass < 3; pass++) {
    for (const box of colliders) {
      const closestX = Math.max(box.minX, Math.min(rx, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(rz, box.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          rx += (dx / dist) * push;
          rz += (dz / dist) * push;
        } else {
          // Center is inside box; push out along shortest axis
          const penLeft = Math.abs(rx - box.minX);
          const penRight = Math.abs(box.maxX - rx);
          const penTop = Math.abs(rz - box.minZ);
          const penBottom = Math.abs(box.maxZ - rz);
          const minPen = Math.min(penLeft, penRight, penTop, penBottom);
          if (minPen === penLeft) rx = box.minX - radius;
          else if (minPen === penRight) rx = box.maxX + radius;
          else if (minPen === penTop) rz = box.minZ - radius;
          else rz = box.maxZ + radius;
        }
      }
    }
  }

  return { x: rx, z: rz };
}

/**
 * Casts a 2D segment against wall-height colliders to clamp the 3rd-person camera cleanly inside rooms.
 */
export function clampCameraRay(
  origin: Vec2,
  desired: Vec2,
  colliders: readonly AABB[],
  margin = 0.25
): Vec2 {
  const dx = desired.x - origin.x;
  const dz = desired.z - origin.z;
  let bestT = 1;

  for (const box of colliders) {
    if (box.height < 1.6) continue; // ignore low tables/desks for head-height camera ray
    const minX = box.minX - margin;
    const maxX = box.maxX + margin;
    const minZ = box.minZ - margin;
    const maxZ = box.maxZ + margin;

    let tmin = 0;
    let tmax = bestT;

    if (Math.abs(dx) < 1e-6) {
      if (origin.x < minX || origin.x > maxX) continue;
    } else {
      let t1 = (minX - origin.x) / dx;
      let t2 = (maxX - origin.x) / dx;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (Math.abs(dz) < 1e-6) {
      if (origin.z < minZ || origin.z > maxZ) continue;
    } else {
      let t1 = (minZ - origin.z) / dz;
      let t2 = (maxZ - origin.z) / dz;
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) continue;
    }

    if (tmin > 0.05 && tmin < bestT) {
      bestT = tmin;
    }
  }

  return {
    x: origin.x + dx * bestT,
    z: origin.z + dz * bestT,
  };
}

/**
 * Lightweight 2D grid A* pathfinder with waypoint smoothing for walkable NPCs.
 */
export class NavGrid {
  readonly cellSize: number;
  readonly cols: number;
  readonly rows: number;
  private blocked: Uint8Array;

  constructor(colliders: readonly AABB[], cellSize = 0.4, agentRadius = 0.34) {
    this.cellSize = cellSize;
    this.cols = Math.ceil((HOUSE_BOUNDS.maxX - HOUSE_BOUNDS.minX) / cellSize);
    this.rows = Math.ceil((HOUSE_BOUNDS.maxZ - HOUSE_BOUNDS.minZ) / cellSize);
    this.blocked = new Uint8Array(this.cols * this.rows);

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const p = this.cellToWorld(c, r);
        let isBlocked = false;
        for (const box of colliders) {
          if (
            p.x >= box.minX - agentRadius &&
            p.x <= box.maxX + agentRadius &&
            p.z >= box.minZ - agentRadius &&
            p.z <= box.maxZ + agentRadius
          ) {
            isBlocked = true;
            break;
          }
        }
        this.blocked[r * this.cols + c] = isBlocked ? 1 : 0;
      }
    }
  }

  private worldToCell(p: Vec2): { c: number; r: number } {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor((p.x - HOUSE_BOUNDS.minX) / this.cellSize)));
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor((p.z - HOUSE_BOUNDS.minZ) / this.cellSize)));
    return { c, r };
  }

  private cellToWorld(c: number, r: number): Vec2 {
    return {
      x: HOUSE_BOUNDS.minX + (c + 0.5) * this.cellSize,
      z: HOUSE_BOUNDS.minZ + (r + 0.5) * this.cellSize,
    };
  }

  private isWalkable(c: number, r: number): boolean {
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows) return false;
    return this.blocked[r * this.cols + c] === 0;
  }

  private nearestWalkable(start: { c: number; r: number }): { c: number; r: number } {
    if (this.isWalkable(start.c, start.r)) return start;
    for (let rad = 1; rad <= 6; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const nc = start.c + dc;
          const nr = start.r + dr;
          if (this.isWalkable(nc, nr)) return { c: nc, r: nr };
        }
      }
    }
    return start;
  }

  private hasLineOfSight(a: Vec2, b: Vec2): boolean {
    const dist = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.max(2, Math.ceil(dist / (this.cellSize * 0.5)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const cell = this.worldToCell({
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
      });
      if (!this.isWalkable(cell.c, cell.r)) return false;
    }
    return true;
  }

  findPath(from: Vec2, to: Vec2): Vec2[] {
    if (Math.hypot(to.x - from.x, to.z - from.z) < 0.35) {
      return [{ ...to }];
    }
    if (this.hasLineOfSight(from, to)) {
      return [{ ...to }];
    }

    const start = this.nearestWalkable(this.worldToCell(from));
    const goal = this.nearestWalkable(this.worldToCell(to));
    const startIdx = start.r * this.cols + start.c;
    const goalIdx = goal.r * this.cols + goal.c;

    if (startIdx === goalIdx) return [{ ...to }];

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total).fill(Infinity);
    const fScore = new Float32Array(total).fill(Infinity);
    const cameFrom = new Int32Array(total).fill(-1);
    const closed = new Uint8Array(total);
    const inOpen = new Uint8Array(total);
    const open: number[] = [startIdx];

    gScore[startIdx] = 0;
    fScore[startIdx] = Math.hypot(goal.c - start.c, goal.r - start.r);
    inOpen[startIdx] = 1;

    const dirs = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];

    let found = false;
    while (open.length > 0) {
      let bestPos = 0;
      let bestIdx = open[0];
      let bestF = fScore[bestIdx];
      for (let i = 1; i < open.length; i++) {
        const idx = open[i];
        if (fScore[idx] < bestF) {
          bestF = fScore[idx];
          bestIdx = idx;
          bestPos = i;
        }
      }

      if (bestIdx === goalIdx) {
        found = true;
        break;
      }

      open[bestPos] = open[open.length - 1];
      open.pop();
      inOpen[bestIdx] = 0;
      closed[bestIdx] = 1;

      const cr = Math.floor(bestIdx / this.cols);
      const cc = bestIdx - cr * this.cols;

      for (const [dc, dr, cost] of dirs) {
        const nc = cc + dc;
        const nr = cr + dr;
        if (!this.isWalkable(nc, nr)) continue;
        // Prevent corner cutting across diagonal blocked cells
        if (dc !== 0 && dr !== 0 && (!this.isWalkable(cc + dc, cr) || !this.isWalkable(cc, cr + dr))) {
          continue;
        }
        const nIdx = nr * this.cols + nc;
        if (closed[nIdx]) continue;

        const tentativeG = gScore[bestIdx] + cost;
        if (tentativeG < gScore[nIdx]) {
          cameFrom[nIdx] = bestIdx;
          gScore[nIdx] = tentativeG;
          fScore[nIdx] = tentativeG + Math.hypot(goal.c - nc, goal.r - nr);
          if (!inOpen[nIdx]) {
            open.push(nIdx);
            inOpen[nIdx] = 1;
          }
        }
      }
    }

    if (!found) {
      return [{ ...to }];
    }

    const rawPoints: Vec2[] = [];
    let cur = goalIdx;
    while (cur !== -1 && cur !== startIdx) {
      const r = Math.floor(cur / this.cols);
      const c = cur - r * this.cols;
      rawPoints.push(this.cellToWorld(c, r));
      cur = cameFrom[cur];
    }
    rawPoints.reverse();
    if (rawPoints.length > 0) {
      rawPoints[rawPoints.length - 1] = { ...to };
    } else {
      rawPoints.push({ ...to });
    }

    // String-pull / smooth waypoints so NPCs walk natural diagonals instead of zig-zags
    const smoothed: Vec2[] = [];
    let anchor = from;
    let i = 0;
    while (i < rawPoints.length) {
      let farthest = i;
      for (let j = rawPoints.length - 1; j > i; j--) {
        if (this.hasLineOfSight(anchor, rawPoints[j])) {
          farthest = j;
          break;
        }
      }
      smoothed.push(rawPoints[farthest]);
      anchor = rawPoints[farthest];
      i = farthest + 1;
    }

    return smoothed;
  }
}
