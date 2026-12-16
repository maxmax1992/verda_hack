import * as THREE from "three";
import type { ActiveModel, Employee, ProviderConfigPublic, ProviderId } from "../../shared/types";

export type ShirtBrand = "verda" | "openai" | "default";

export interface ShirtStyle {
  brand: ShirtBrand;
  modelLabel: string | null;
  baseColor: string;
  collarColor: string;
}

export const VERDA_SHIRT_COLOR = "#156c46";
export const VERDA_COLLAR_COLOR = "#0e4d31";
export const OPENAI_SHIRT_COLOR = "#171a22";
export const OPENAI_COLLAR_COLOR = "#2a303d";

const VERDA_MODEL_RE = /(kimi|moonshot|deepseek|glm|verda)/i;
const OPENAI_MODEL_RE = /(codex|gpt|chatgpt|openai|(^|[/:_\s-])o[134]($|[._-]))/i;

export function isVerdaModel(model: string | undefined): boolean {
  if (!model) return false;
  return VERDA_MODEL_RE.test(model.trim());
}

export function isOpenAIModel(model: string | undefined): boolean {
  if (!model) return false;
  return OPENAI_MODEL_RE.test(model.trim());
}

function formatVerdaModelLabel(source: string | undefined): string | null {
  const s = (source ?? "").trim();
  if (!s) return null;
  if (/kimi|moonshot/i.test(s)) return "KIMI";
  if (/deepseek/i.test(s)) return "DEEPSEEK";
  if (/glm/i.test(s)) return "GLM";
  return null;
}

function formatOpenAIModelLabel(source: string | undefined, fallback: string | null): string | null {
  const s = (source ?? "").trim();
  if (!s) return fallback;
  if (/codex/i.test(s)) return "CODEX";
  if (/gpt-?5/i.test(s)) return "GPT-5";
  if (/gpt-?4\.1/i.test(s)) return "GPT-4.1";
  if (/gpt-?4o/i.test(s)) return "GPT-4O";
  if (/gpt-?4/i.test(s)) return "GPT-4";
  if (/(^|[/:_\s-])o4($|[._-])/i.test(s)) return "O4";
  if (/(^|[/:_\s-])o3($|[._-])/i.test(s)) return "O3";
  if (/(^|[/:_\s-])o1($|[._-])/i.test(s)) return "O1";
  if (/chatgpt/i.test(s)) return fallback ?? "CHATGPT";
  return fallback;
}

function resolveAutoProvider(providers?: ProviderConfigPublic): ProviderId {
  if (!providers) return "demo";
  const req = providers.defaultProvider;

  if (req === "verda" && providers.verdaConfigured) return "verda";
  if (req === "codex" && providers.codexAvailable) return "codex";
  if (req === "openai" && providers.openaiConfigured) return "openai";
  if (req === "eve" && providers.eveConfigured) return "eve";
  if (req === "demo") return "demo";

  if (providers.eveConfigured) return "eve";
  if (providers.verdaConfigured) return "verda";
  if (providers.codexAvailable) return "codex";
  if (providers.openaiConfigured) return "openai";

  return req === "auto" ? "demo" : req;
}

function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return "#222933";
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const r = clamp(parseInt(clean.slice(0, 2), 16) * (1 + factor));
  const g = clamp(parseInt(clean.slice(2, 4), 16) * (1 + factor));
  const b = clamp(parseInt(clean.slice(4, 6), 16) * (1 + factor));
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

export function resolveEmployeeShirtStyle(
  employee: Pick<Employee, "provider" | "model" | "modelEntryId" | "avatarColor">,
  providers?: ProviderConfigPublic,
  models?: ActiveModel[]
): ShirtStyle {
  const modelEntry = models?.find(
    (m) =>
      (employee.modelEntryId && m.id === employee.modelEntryId) ||
      (employee.model && m.id === employee.model)
  );

  const explicitModel =
    employee.model && employee.model !== "default" && employee.model !== modelEntry?.id
      ? employee.model.trim()
      : "";
  const entryModel =
    modelEntry?.modelId && modelEntry.modelId !== "default" ? modelEntry.modelId.trim() : "";
  const candidateModel = explicitModel || entryModel;

  const effectiveProvider: ProviderId =
    employee.provider !== "auto"
      ? employee.provider
      : modelEntry?.provider ?? resolveAutoProvider(providers);

  // Explicit Demo / Eve employees keep their personal solid tee unless overridden with a specific model
  if (
    (employee.provider === "demo" || employee.provider === "eve") &&
    !explicitModel
  ) {
    return {
      brand: "default",
      modelLabel: null,
      baseColor: employee.avatarColor,
      collarColor: shadeHex(employee.avatarColor, -0.22),
    };
  }

  // Explicit model names take precedence (e.g. kimi-k3-1-pro -> Verda, gpt-5-codex -> OpenAI)
  if (isVerdaModel(candidateModel)) {
    return {
      brand: "verda",
      modelLabel: formatVerdaModelLabel(candidateModel || modelEntry?.label),
      baseColor: VERDA_SHIRT_COLOR,
      collarColor: VERDA_COLLAR_COLOR,
    };
  }

  if (isOpenAIModel(candidateModel)) {
    const fallbackLabel = effectiveProvider === "codex" ? "CODEX" : null;
    return {
      brand: "openai",
      modelLabel: formatOpenAIModelLabel(candidateModel, fallbackLabel),
      baseColor: OPENAI_SHIRT_COLOR,
      collarColor: OPENAI_COLLAR_COLOR,
    };
  }

  // Provider-level mapping when model is "default" or omitted
  if (effectiveProvider === "verda") {
    const labelSource = explicitModel || modelEntry?.label || providers?.verdaModel;
    return {
      brand: "verda",
      modelLabel: formatVerdaModelLabel(labelSource),
      baseColor: VERDA_SHIRT_COLOR,
      collarColor: VERDA_COLLAR_COLOR,
    };
  }

  if (effectiveProvider === "codex") {
    const labelSource =
      explicitModel ||
      (providers?.codexModel && providers.codexModel !== "default" ? providers.codexModel : "");
    return {
      brand: "openai",
      modelLabel: formatOpenAIModelLabel(labelSource, "CODEX"),
      baseColor: OPENAI_SHIRT_COLOR,
      collarColor: OPENAI_COLLAR_COLOR,
    };
  }

  if (effectiveProvider === "openai") {
    const labelSource = explicitModel || modelEntry?.label || providers?.openaiModel;
    if (isVerdaModel(labelSource)) {
      return {
        brand: "verda",
        modelLabel: formatVerdaModelLabel(labelSource),
        baseColor: VERDA_SHIRT_COLOR,
        collarColor: VERDA_COLLAR_COLOR,
      };
    }
    return {
      brand: "openai",
      modelLabel: formatOpenAIModelLabel(labelSource, null),
      baseColor: OPENAI_SHIRT_COLOR,
      collarColor: OPENAI_COLLAR_COLOR,
    };
  }

  return {
    brand: "default",
    modelLabel: null,
    baseColor: employee.avatarColor,
    collarColor: shadeHex(employee.avatarColor, -0.22),
  };
}

export function getShirtStyleKey(style: ShirtStyle): string {
  return `${style.brand}|${style.modelLabel ?? ""}|${style.baseColor}`;
}

function drawCottonFabricBase(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseColor: string,
  collarColor: string,
  side: "front" | "back"
) {
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // Soft vertical chest/back cotton draping highlight + side shadow
  const drape = ctx.createLinearGradient(0, 0, w, 0);
  drape.addColorStop(0, "rgba(0, 0, 0, 0.16)");
  drape.addColorStop(0.18, "rgba(255, 255, 255, 0.04)");
  drape.addColorStop(0.5, "rgba(255, 255, 255, 0.07)");
  drape.addColorStop(0.82, "rgba(255, 255, 255, 0.04)");
  drape.addColorStop(1, "rgba(0, 0, 0, 0.16)");
  ctx.fillStyle = drape;
  ctx.fillRect(0, 0, w, h);

  // Subtle top-to-bottom natural shade
  const vShade = ctx.createLinearGradient(0, 0, 0, h);
  vShade.addColorStop(0, "rgba(255, 255, 255, 0.05)");
  vShade.addColorStop(0.65, "rgba(0, 0, 0, 0)");
  vShade.addColorStop(1, "rgba(0, 0, 0, 0.16)");
  ctx.fillStyle = vShade;
  ctx.fillRect(0, 0, w, h);

  // Subtle knit texture lines
  ctx.fillStyle = "rgba(255, 255, 255, 0.024)";
  for (let y = 0; y < h; y += 6) {
    ctx.fillRect(0, y, w, 2);
  }

  // Crewneck collar rib arc at top center
  const collarDepth = side === "front" ? 56 : 26;
  const collarHalfW = 104;

  // Inner collar drop shadow
  ctx.strokeStyle = "rgba(0, 0, 0, 0.25)";
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.moveTo(w / 2 - collarHalfW, -4);
  ctx.quadraticCurveTo(w / 2, collarDepth + 14, w / 2 + collarHalfW, -4);
  ctx.stroke();

  // Ribbed collar band
  ctx.strokeStyle = collarColor;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.moveTo(w / 2 - collarHalfW, -6);
  ctx.quadraticCurveTo(w / 2, collarDepth + 8, w / 2 + collarHalfW, -6);
  ctx.stroke();

  // Fine collar stitch line
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(w / 2 - collarHalfW - 6, 0);
  ctx.quadraticCurveTo(w / 2, collarDepth + 20, w / 2 + collarHalfW + 6, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bottom hem double-needle stitch
  ctx.strokeStyle = "rgba(255, 255, 255, 0.13)";
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(12, h - 30);
  ctx.lineTo(w - 12, h - 30);
  ctx.moveTo(12, h - 22);
  ctx.lineTo(w - 12, h - 22);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawVerdaEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Subtle architectural circular badge backdrop
  ctx.fillStyle = "rgba(6, 36, 23, 0.45)";
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.56, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = "rgba(94, 247, 168, 0.42)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.56, 0, Math.PI * 2);
  ctx.stroke();

  // Left vibrant Verda mint blade of geometric V
  ctx.fillStyle = "#5ef7a8";
  ctx.beginPath();
  ctx.moveTo(-size * 0.36, -size * 0.3);
  ctx.lineTo(-size * 0.14, -size * 0.3);
  ctx.lineTo(size * 0.04, size * 0.32);
  ctx.lineTo(-size * 0.1, size * 0.32);
  ctx.closePath();
  ctx.fill();

  // Right crisp white blade of geometric V (interlocking angled notch)
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.moveTo(size * 0.15, -size * 0.3);
  ctx.lineTo(size * 0.37, -size * 0.3);
  ctx.lineTo(size * 0.1, size * 0.32);
  ctx.lineTo(-size * 0.02, size * 0.04);
  ctx.closePath();
  ctx.fill();

  // Energetic green apex diamond spark at top center
  ctx.fillStyle = "#5ef7a8";
  ctx.beginPath();
  ctx.moveTo(0, -size * 0.34);
  ctx.lineTo(size * 0.075, -size * 0.22);
  ctx.lineTo(0, -size * 0.1);
  ctx.lineTo(-size * 0.075, -size * 0.22);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawOpenAIRosette(ctx: CanvasRenderingContext2D, cx: number, cy: number, outerRadius: number) {
  ctx.save();
  ctx.translate(cx, cy);

  // Exact 6-fold rotational interlocking loop construction around a central regular hexagon
  const r = outerRadius / 2.74;
  const h = 0.72 * r;
  const a = (h * Math.sqrt(3)) / 2;
  const xt = h * 0.5;
  const c0x = xt;
  const c0y = -(a + r);

  // Compute exact outer intersection angle between circle C0 and adjacent circle C5 (-60 deg)
  const ang = -Math.PI / 3;
  const c5x = c0x * Math.cos(ang) - c0y * Math.sin(ang);
  const c5y = c0x * Math.sin(ang) + c0y * Math.cos(ang);
  const dx = c5x - c0x;
  const dy = c5y - c0y;
  const dist = Math.hypot(dx, dy);
  const dirToC5 = Math.atan2(dy, dx);
  const delta = Math.acos(Math.min(1, dist / (2 * r)));

  // Pick the intersection farther from origin (outer lobe seam)
  const a1 = dirToC5 + delta;
  const a2 = dirToC5 - delta;
  const r1 = Math.hypot(c0x + r * Math.cos(a1), c0y + r * Math.sin(a1));
  const r2 = Math.hypot(c0x + r * Math.cos(a2), c0y + r * Math.sin(a2));
  const endAngle = r1 > r2 ? a1 : a2;

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(9, outerRadius * 0.135);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  for (let k = 0; k < 6; k++) {
    ctx.save();
    ctx.rotate((k * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(-h / 2, -a);
    ctx.lineTo(xt, -a);
    ctx.arc(c0x, c0y, r, Math.PI / 2, endAngle, true);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawModelPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string,
  bg: string,
  border: string,
  ink: string
) {
  ctx.save();
  ctx.font = "700 30px 'IBM Plex Mono', ui-monospace, monospace";
  const textW = ctx.measureText(text).width;
  const pillW = Math.max(150, textW + 52);
  const pillH = 54;
  const x = cx - pillW / 2;
  const y = cy - pillH / 2;

  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, pillW, pillH, 27);
  ctx.fill();

  ctx.strokeStyle = border;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + 2);
  ctx.restore();
}

function drawVerdaGraphic(
  ctx: CanvasRenderingContext2D,
  w: number,
  modelLabel: string | null,
  side: "front" | "back"
) {
  const cx = w / 2;
  const emblemY = side === "front" ? 214 : 204;
  const emblemSize = side === "front" ? 176 : 196;

  drawVerdaEmblem(ctx, cx, emblemY, emblemSize);

  // Wordmark
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 66px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("VERDA", cx, side === "front" ? 366 : 368);

  // Crisp Verda accent divider
  ctx.fillStyle = "#5ef7a8";
  ctx.fillRect(cx - 56, side === "front" ? 408 : 412, 112, 5);
  ctx.restore();

  const pillText = modelLabel ?? "CLOUD";
  drawModelPill(
    ctx,
    cx,
    side === "front" ? 464 : 470,
    pillText,
    "rgba(7, 42, 26, 0.88)",
    "#5ef7a8",
    "#7bffbc"
  );
}

function drawOpenAIGraphic(
  ctx: CanvasRenderingContext2D,
  w: number,
  modelLabel: string | null,
  side: "front" | "back"
) {
  const cx = w / 2;
  const emblemY = side === "front" ? 212 : 202;
  const emblemRadius = side === "front" ? 88 : 96;

  // Subtle Codex electric-blue radial glow behind emblem
  const glow = ctx.createRadialGradient(cx, emblemY, 8, cx, emblemY, emblemRadius * 1.45);
  glow.addColorStop(0, "rgba(96, 165, 250, 0.22)");
  glow.addColorStop(0.55, "rgba(129, 140, 248, 0.08)");
  glow.addColorStop(1, "rgba(23, 26, 34, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, emblemY, emblemRadius * 1.45, 0, Math.PI * 2);
  ctx.fill();

  drawOpenAIRosette(ctx, cx, emblemY, emblemRadius);

  // Wordmark
  ctx.save();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 62px 'Plus Jakarta Sans', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("OpenAI", cx, side === "front" ? 364 : 366);

  // Gradient Codex accent bar
  const barGrad = ctx.createLinearGradient(cx - 64, 0, cx + 64, 0);
  barGrad.addColorStop(0, "#60a5fa");
  barGrad.addColorStop(1, "#a78bfa");
  ctx.fillStyle = barGrad;
  ctx.fillRect(cx - 58, side === "front" ? 406 : 410, 116, 5);
  ctx.restore();

  const pillText = modelLabel === "CODEX" ? ">_ CODEX" : modelLabel ?? "OPENAI";
  drawModelPill(
    ctx,
    cx,
    side === "front" ? 464 : 470,
    pillText,
    "rgba(30, 41, 66, 0.9)",
    "#60a5fa",
    "#bfdbfe"
  );
}

export function createShirtTexture(
  style: ShirtStyle,
  side: "front" | "back"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  // Exact 0.44 : 0.54 aspect ratio matching NPC torso BoxGeometry(0.44, 0.54, 0.24)
  canvas.width = 512;
  canvas.height = 628;
  const ctx = canvas.getContext("2d")!;

  drawCottonFabricBase(ctx, canvas.width, canvas.height, style.baseColor, style.collarColor, side);

  if (style.brand === "verda") {
    drawVerdaGraphic(ctx, canvas.width, style.modelLabel, side);
  } else if (style.brand === "openai") {
    drawOpenAIGraphic(ctx, canvas.width, style.modelLabel, side);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ShirtMaterialSet {
  /** BoxGeometry face order: [+x, -x, +y, -y, +z (back), -z (front)] */
  torsoMaterials: THREE.MeshStandardMaterial[];
  sleeveMaterial: THREE.MeshStandardMaterial;
  collarMaterial: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export class ShirtMaterialCache {
  private sets = new Map<string, ShirtMaterialSet>();

  get(style: ShirtStyle): ShirtMaterialSet {
    const key = getShirtStyleKey(style);
    const cached = this.sets.get(key);
    if (cached) return cached;

    const frontTex = createShirtTexture(style, "front");
    const backTex = createShirtTexture(style, "back");

    const fabricMat = new THREE.MeshStandardMaterial({
      color: style.baseColor,
      roughness: 0.84,
      metalness: 0.02,
    });
    const frontMat = new THREE.MeshStandardMaterial({
      map: frontTex,
      roughness: 0.84,
      metalness: 0.02,
    });
    const backMat = new THREE.MeshStandardMaterial({
      map: backTex,
      roughness: 0.84,
      metalness: 0.02,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: style.collarColor,
      roughness: 0.88,
      metalness: 0.02,
    });

    // BoxGeometry material groups: 0:+x, 1:-x, 2:+y, 3:-y, 4:+z (NPC back), 5:-z (NPC front)
    const set: ShirtMaterialSet = {
      torsoMaterials: [fabricMat, fabricMat, fabricMat, fabricMat, backMat, frontMat],
      sleeveMaterial: fabricMat,
      collarMaterial: collarMat,
      dispose: () => {
        frontTex.dispose();
        backTex.dispose();
        fabricMat.dispose();
        frontMat.dispose();
        backMat.dispose();
        collarMat.dispose();
      },
    };

    this.sets.set(key, set);
    return set;
  }

  dispose() {
    for (const set of this.sets.values()) {
      set.dispose();
    }
    this.sets.clear();
  }
}
