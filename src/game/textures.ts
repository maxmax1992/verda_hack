import * as THREE from "three";
import type { RoomBannerSpec } from "../../shared/houseLayout";
import type { StickyColor, TaskNote } from "../../shared/types";
import { drawOpenAIRosette, drawVerdaEmblem } from "./shirts";

export const STICKY_HEX: Record<StickyColor, { bg: string; fold: string; ink: string }> = {
  yellow: { bg: "#fce67a", fold: "#e5c84a", ink: "#2a2310" },
  pink: { bg: "#ffb7c5", fold: "#e592a5", ink: "#33141c" },
  cyan: { bg: "#9ee8f5", fold: "#6dcbe0", ink: "#0f2b33" },
  lime: { bg: "#c5f08e", fold: "#9fd662", ink: "#1b2e0e" },
  amber: { bg: "#ffc987", fold: "#e6a65a", ink: "#33200d" },
};

export function createOakFloorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#b58b60";
  ctx.fillRect(0, 0, 512, 512);

  const plankH = 64;
  for (let row = 0; row < 8; row++) {
    const y = row * plankH;
    const offset = (row % 2) * 180 + ((row * 53) % 90);
    for (let seg = -1; seg < 3; seg++) {
      const x = seg * 256 + offset;
      const shade = ((row * 17 + seg * 31) % 24) - 12;
      ctx.fillStyle = `rgb(${207 + shade}, ${149 + Math.round(shade * 0.8)}, ${99 + Math.round(shade * 0.6)})`;
      ctx.fillRect(x, y, 254, plankH - 2);

      // Subtle wood grain strokes
      ctx.strokeStyle = `rgba(92, 61, 34, 0.14)`;
      ctx.lineWidth = 1.2;
      for (let g = 0; g < 6; g++) {
        ctx.beginPath();
        const gy = y + 7 + g * 9;
        ctx.moveTo(x, gy);
        ctx.bezierCurveTo(x + 80, gy + 2, x + 170, gy - 2, x + 254, gy);
        ctx.stroke();
      }
    }
    // Plank seam
    ctx.fillStyle = "rgba(72, 48, 28, 0.35)";
    ctx.fillRect(0, y + plankH - 2, 512, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlasterWallTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#efe9df";
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1600; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const v = 225 + (i % 18);
    ctx.fillStyle = `rgba(${v}, ${v - 7}, ${v - 16}, 0.25)`;
    ctx.fillRect(x, y, 3, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRugTexture(accent = "#c86d4b"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#dfd6c7";
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = "rgba(105, 92, 76, 0.14)";
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();
  }

  ctx.strokeStyle = accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(18, 18, 220, 220);

  ctx.strokeStyle = "rgba(44, 52, 56, 0.25)";
  ctx.lineWidth = 2;
  ctx.strokeRect(32, 32, 192, 192);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMonitorTexture(active: boolean, accentHex = "#4dd4ac"): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = active ? "#0e1726" : "#151a24";
  ctx.fillRect(0, 0, 256, 160);

  // Top bar
  ctx.fillStyle = "#1d283a";
  ctx.fillRect(0, 0, 256, 18);
  ctx.fillStyle = "#f26b5e";
  ctx.beginPath();
  ctx.arc(10, 9, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4be4f";
  ctx.beginPath();
  ctx.arc(21, 9, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#5bc964";
  ctx.beginPath();
  ctx.arc(32, 9, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Left sidebar
  ctx.fillStyle = "#131e31";
  ctx.fillRect(0, 18, 52, 142);

  // Code lines
  const widths = [110, 145, 76, 130, 92, 155, 64, 120, 138, 84];
  for (let i = 0; i < widths.length; i++) {
    const y = 30 + i * 12;
    ctx.fillStyle = i % 3 === 0 ? accentHex : active ? "#7ea4d8" : "#3a4961";
    ctx.fillRect(62 + (i % 2) * 14, y, widths[i] * (active ? 1 : 0.6), 5);
  }

  // Active live pulse dot
  if (active) {
    ctx.fillStyle = accentHex;
    ctx.fillRect(216, 5, 30, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createKanbanBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1600;
  canvas.height = 700;
  const ctx = canvas.getContext("2d")!;

  // Clean architectural matte whiteboard surface
  ctx.fillStyle = "#fbfaf6";
  ctx.fillRect(0, 0, 1600, 700);

  // Subtle dot grid
  ctx.fillStyle = "rgba(40, 48, 58, 0.12)";
  for (let y = 110; y < 680; y += 34) {
    for (let x = 28; x < 1580; x += 34) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Top header banner
  ctx.fillStyle = "#1b2351";
  ctx.fillRect(0, 0, 1600, 86);

  ctx.fillStyle = "#f4efe6";
  ctx.font = "800 64px Baloo, system-ui, sans-serif";
  ctx.fillText("TASK BOARD", 44, 66);

  ctx.fillStyle = "#f3c159";
  ctx.font = "800 42px Baloo, Quicksand, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("[ E ]  ADD TASK", 1556, 59);
  ctx.textAlign = "left";

  const cols = [
    { label: "TO DO", color: "#4358c2" },
    { label: "IN PROGRESS", color: "#b65416" },
    { label: "BLOCKED", color: "#c33559" },
    { label: "DONE", color: "#117862" },
  ];

  const colW = 1600 / 4;
  cols.forEach((col, i) => {
    const x = i * colW;
    // Column header strip
    ctx.fillStyle = col.color;
    ctx.fillRect(x + 14, 102, colW - 28, 55);

    ctx.fillStyle = "#ffffff";
    ctx.font = "800 42px Baloo, sans-serif";
    ctx.fillText(col.label, x + 36, 144);

    // Vertical divider
    if (i > 0) {
      ctx.strokeStyle = "rgba(26, 34, 45, 0.16)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x, 96);
      ctx.lineTo(x, 686);
      ctx.stroke();
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createStickyNoteTexture(task: TaskNote, assigneeLabel: string): THREE.CanvasTexture {
  const palette = STICKY_HEX[task.color] ?? STICKY_HEX.yellow;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 224;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, 256, 224);

  // Subtle adhesive top band
  ctx.fillStyle = "rgba(0, 0, 0, 0.06)";
  ctx.fillRect(0, 0, 256, 28);

  // Folded corner illusion
  ctx.fillStyle = palette.fold;
  ctx.beginPath();
  ctx.moveTo(222, 224);
  ctx.lineTo(256, 190);
  ctx.lineTo(256, 224);
  ctx.closePath();
  ctx.fill();

  // Priority dot
  const prioColor =
    task.priority === "urgent"
      ? "#d62839"
      : task.priority === "high"
      ? "#d96b1f"
      : task.priority === "medium"
      ? "#2a6f97"
      : "#4d7c4f";
  ctx.fillStyle = prioColor;
  ctx.beginPath();
  ctx.arc(20, 14, 6, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.ink;
  ctx.font = "700 16px Quicksand, sans-serif";
  ctx.fillText(task.priority.toUpperCase(), 34, 19);

  // Wrapped title text
  ctx.font = "700 22px Quicksand, system-ui, sans-serif";
  const words = task.title.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 224 && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  lines.slice(0, 4).forEach((l, idx) => {
    ctx.fillText(l, 16, 62 + idx * 28, 224);
  });

  // Bottom assignee badge
  ctx.fillStyle = "rgba(0, 0, 0, 0.1)";
  ctx.fillRect(14, 178, 196, 30);
  ctx.fillStyle = palette.ink;
  ctx.font = "700 17px Quicksand, sans-serif";
  ctx.fillText(assigneeLabel.slice(0, 20), 22, 198, 180);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpeechBubbleTexture(text: string, isAlert = false): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d")!;

  ctx.clearRect(0, 0, 512, 160);

  // Rounded pill bubble
  const x = 14;
  const y = 10;
  const w = 484;
  const h = 114;
  const r = 24;

  ctx.fillStyle = isAlert ? "#fff3d6" : "rgba(255, 253, 248, 0.96)";
  ctx.strokeStyle = isAlert ? "#d97706" : "#1e293b";
  ctx.lineWidth = 4;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(274, y + h);
  ctx.lineTo(256, 150);
  ctx.lineTo(238, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Wrap text
  ctx.fillStyle = "#141a22";
  ctx.font = "700 24px Quicksand, system-ui, sans-serif";
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > 436 && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  const visible = lines.slice(0, 3);
  const startY = visible.length === 1 ? 74 : visible.length === 2 ? 56 : 44;
  visible.forEach((l, i) => {
    ctx.fillText(l, 36, startY + i * 28, 436);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createNameplateTexture(
  name: string,
  role: string,
  statusText: string,
  accentHex: string,
  alert: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 112;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 420, 112);

  // Dark glass capsule
  ctx.fillStyle = alert ? "rgba(180, 68, 16, 0.94)" : "#161d43";
  ctx.beginPath();
  ctx.roundRect(12, 12, 396, 88, 18);
  ctx.fill();

  ctx.strokeStyle = alert ? "#fbbf24" : accentHex;
  ctx.lineWidth = 6;
  ctx.stroke();

  // Accent status dot
  ctx.fillStyle = alert ? "#fde047" : accentHex;
  ctx.beginPath();
  ctx.arc(38, 44, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#f8f6f0";
  ctx.font = "800 39px Baloo, system-ui, sans-serif";
  ctx.fillText(name.slice(0, 22), 58, 54, 334);

  ctx.fillStyle = "#cbd5e1";
  ctx.font = "700 23px Quicksand, sans-serif";
  ctx.fillText(`${role.slice(0, 20)} · ${statusText}`, 58, 84, 334);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRoomBannerTexture(banner: RoomBannerSpec): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;

  const isVerda = banner.id === "verda";
  const bgGrad = ctx.createLinearGradient(0, 0, 1024, 0);
  if (isVerda) {
    bgGrad.addColorStop(0, "#0b2e1f");
    bgGrad.addColorStop(0.55, "#15593c");
    bgGrad.addColorStop(1, "#0d3625");
  } else {
    bgGrad.addColorStop(0, "#101520");
    bgGrad.addColorStop(0.55, "#1a2336");
    bgGrad.addColorStop(1, "#121826");
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1024, 192);

  // Soft accent radial glow behind the emblem
  ctx.save();
  ctx.globalAlpha = 0.24;
  const glow = ctx.createRadialGradient(102, 96, 10, 102, 96, 190);
  glow.addColorStop(0, banner.accentColor);
  glow.addColorStop(1, "rgba(15, 22, 33, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 320, 192);
  ctx.restore();

  // Subtle architectural dot grid
  ctx.fillStyle = "rgba(248, 244, 236, 0.05)";
  for (let y = 26; y < 176; y += 24) {
    for (let x = 24; x < 1004; x += 28) {
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Top & bottom accent bars
  if (isVerda) {
    ctx.fillStyle = banner.accentColor;
  } else {
    const barGrad = ctx.createLinearGradient(0, 0, 1024, 0);
    barGrad.addColorStop(0, "#60a5fa");
    barGrad.addColorStop(1, "#a78bfa");
    ctx.fillStyle = barGrad;
  }
  ctx.fillRect(0, 0, 1024, 8);
  ctx.save();
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, 187, 1024, 5);
  ctx.restore();

  // Brand emblem matching employee T-shirts
  if (isVerda) {
    drawVerdaEmblem(ctx, 102, 96, 114);
  } else {
    drawOpenAIRosette(ctx, 102, 96, 60);
  }

  // Primary room title
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 72px Baloo, system-ui, sans-serif";
  ctx.fillText(banner.title, 192, 106, 540);

  // Subtitle
  ctx.fillStyle = isVerda ? "#7bffbc" : "#93c5fd";
  ctx.font = "700 25px Quicksand, system-ui, sans-serif";
  ctx.fillText(banner.subtitle, 194, 148, 540);

  // Right wing pill (measured so dot + label stay optically centered)
  ctx.font = "700 23px Quicksand, system-ui, sans-serif";
  const pillTextW = ctx.measureText(banner.wingLabel).width;
  const pillW = Math.ceil(pillTextW + 70);
  const pillX = 992 - pillW;
  ctx.fillStyle = isVerda ? "rgba(6, 36, 23, 0.78)" : "rgba(12, 18, 30, 0.78)";
  ctx.beginPath();
  ctx.roundRect(pillX, 66, pillW, 60, 30);
  ctx.fill();
  ctx.strokeStyle = banner.accentColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = banner.accentColor;
  ctx.beginPath();
  ctx.arc(pillX + 28, 96, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#eef4fb";
  ctx.fillText(banner.wingLabel, pillX + 48, 104);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Woven sunburst with a compass star pointing toward the board.
export function createLobbyRugTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  ctx.translate(512, 512);
  for (const [radius, color] of [
    [510, "#18234e"], [498, "#ffbd45"], [479, "#1c3465"], [434, "#50e4d3"], [426, "#126384"],
  ] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 24; i++) {
    ctx.rotate(Math.PI / 12);
    ctx.fillStyle = "#197392";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 426, 0, Math.PI / 24);
    ctx.fill();
    ctx.fillStyle = "#ffdb78";
    ctx.fillRect(-6, -463, 12, 12);
  }
  for (const [radius, color] of [[370, "#18335e"], [335, "#ffcb4e"], [255, "#fff3c9"]] as const) {
    ctx.fillStyle = color;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      const length = radius * (i % 2 ? 0.35 : i % 4 ? 0.63 : 1);
      ctx.lineTo(Math.cos(angle) * length, Math.sin(angle) * length);
    }
    ctx.closePath();
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
