import { afterEach, describe, expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BOARD_STAND_POINTS,
  DESK_SLOTS,
  FRONT_DOOR_SPAWN,
  HOUSE_BOUNDS,
  HOUSE_COLLIDERS,
  ROOM_BANNERS,
} from "../shared/houseLayout";
import { ProviderConfigStore } from "../server/config";
import { HouseEngine } from "../server/engine";
import { WorkspaceStore } from "../server/workspace";
import { clampCameraRay, NavGrid, resolveCircleColliders } from "../src/game/physics";

const tempDirs: string[] = [];

function makeTempWorkspace() {
  const dir = mkdtempSync(join(tmpdir(), "founder-house-test-"));
  tempDirs.push(dir);
  return new WorkspaceStore(dir);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("3D physics & A* navigation", () => {
  it("prevents walking through the central Kanban board wall and perimeter walls", () => {
    // Attempt to walk straight into the board wall at z = -3.41
    const pushed = resolveCircleColliders(0, -3.4, 0.38, HOUSE_COLLIDERS);
    expect(pushed.z > -3.28 || pushed.z < -3.55).toBe(true);

    // Attempt to walk outside the North glass wall
    const clamped = resolveCircleColliders(0, -14, 0.38, HOUSE_COLLIDERS);
    expect(clamped.z).toBeGreaterThan(-8.86);
  });

  it("clamps 3rd-person camera ray inside room walls", () => {
    const clamped = clampCameraRay({ x: 0, z: -8.0 }, { x: 0, z: -12.0 }, HOUSE_COLLIDERS);
    expect(clamped.z).toBeGreaterThan(-9.0);
  });

  it("finds valid A* paths from front door and every desk to the Kanban board", () => {
    const nav = new NavGrid(HOUSE_COLLIDERS);
    const boardSpot = BOARD_STAND_POINTS[0];

    const fromDoor = nav.findPath(FRONT_DOOR_SPAWN, boardSpot);
    expect(fromDoor.length).toBeGreaterThan(0);
    expect(fromDoor[fromDoor.length - 1]).toEqual(boardSpot);

    for (const slot of DESK_SLOTS) {
      const path = nav.findPath(slot.seatPos, boardSpot);
      expect(path.length).toBeGreaterThan(0);
      expect(path[path.length - 1]).toEqual(boardSpot);
    }

    // Cross-wing Engineering -> Product path through glass doorways
    const crossWing = nav.findPath(DESK_SLOTS[1].seatPos, DESK_SLOTS[4].standPos);
    expect(crossWing.length).toBeGreaterThan(1);
    expect(crossWing[crossWing.length - 1]).toEqual(DESK_SLOTS[4].standPos);
  });

  it("places Verda and Codex room banners facing each other over clear doorways", () => {
    const verda = ROOM_BANNERS.find((b) => b.id === "verda");
    const codex = ROOM_BANNERS.find((b) => b.id === "codex");
    expect(verda?.title).toBe("VERDA ROOM");
    expect(codex?.title).toBe("CODEX ROOM");
    expect(verda!.x).toBe(-codex!.x);
    expect(verda!.z).toBe(codex!.z);
    expect(verda!.hallFacing).toBe("east");
    expect(codex!.hallFacing).toBe("west");

    for (const banner of [verda!, codex!]) {
      expect(banner.y - banner.height / 2).toBeGreaterThanOrEqual(2.5);
      expect(banner.y + banner.height / 2).toBeLessThan(HOUSE_BOUNDS.ceilingY);
      const walkable = resolveCircleColliders(banner.x, banner.z, 0.38, HOUSE_COLLIDERS);
      expect(walkable).toEqual({ x: banner.x, z: banner.z });
    }
  });
});

describe("ProviderConfigStore", () => {
  it("resolves auto fallback chain across Eve, Verda, OpenAI, and Demo", () => {
    const store = new ProviderConfigStore({}, { detectCodexCli: false });
    expect(store.resolveProvider("auto")).toBe("demo");

    store.update({ openaiApiKey: "sk-test" });
    expect(store.resolveProvider("auto")).toBe("openai");
    expect(store.getPublic().audioTranscriptionAvailable).toBe(true);

    store.update({ verdaApiKey: "vk-test" });
    expect(store.resolveProvider("auto")).toBe("verda");
    expect(store.resolveProvider("openai")).toBe("openai");

    store.update({ eveBaseUrl: "http://127.0.0.1:3030" });
    expect(store.resolveProvider("auto")).toBe("eve");
    expect(store.resolveProvider("verda")).toBe("verda");
  });

  it("parses Verda .env snippet without leaking Verda key into OpenAI API config", () => {
    const store = new ProviderConfigStore(
      {
        VERDA_INFERENCE_BASE_URL: "https://inference.verda.com",
        VERDA_INFERENCE_API_KEY: "dc_example_key",
        OPENAI_BASE_URL: "https://inference.verda.com/v1",
        OPENAI_API_KEY: "dc_example_key",
        ANTHROPIC_MODEL: "kimi-k3-1-pro",
      },
      { detectCodexCli: false }
    );
    const pub = store.getPublic();
    expect(pub.verdaConfigured).toBe(true);
    expect(pub.verdaBaseUrl).toBe("https://inference.verda.com/v1");
    expect(pub.verdaModel).toBe("kimi-k3-1-pro");
    expect(pub.openaiConfigured).toBe(false);
    expect(store.listModels().map((m) => m.label)).toEqual(["Kimi K3.1 Pro", "ChatGPT"]);
  });
});

describe("HouseEngine agent workflow", () => {
  it("triages an unassigned post-it, delegates, writes a workspace artifact, and completes it", async () => {
    const ws = makeTempWorkspace();
    const config = new ProviderConfigStore({}, { detectCodexCli: false });
    const engine = new HouseEngine(config, ws, { stepDelayMs: 0, seedInitialWorld: true });

    const task = engine.createTask({
      title: "Add health check endpoint",
      description: "Implement a concise JSON health check route with status, uptime, and version metadata.",
      priority: "low",
      color: "cyan",
      assigneeId: null,
    });

    // Wait a tick for async demo orchestration to finish
    await new Promise((r) => setTimeout(r, 80));

    const snap = engine.getSnapshot();
    const doneTask = snap.tasks.find((t) => t.id === task.id)!;
    expect(doneTask.status).toBe("done");
    expect(doneTask.assigneeId).toBeTruthy();
    expect(doneTask.artifactFiles.length).toBeGreaterThan(0);

    const artifactContent = ws.readArtifact(doneTask.artifactFiles[0]);
    expect(artifactContent).toContain("Add health check endpoint");

    engine.dispose();
  });

  it("escalates an unclear strategic task up the management chain to the CEO and completes after resolution", async () => {
    const ws = makeTempWorkspace();
    const config = new ProviderConfigStore({}, { detectCodexCli: false });
    const engine = new HouseEngine(config, ws, { stepDelayMs: 0, seedInitialWorld: true });

    const task = engine.createTask({
      title: "Decide launch pricing tiers",
      description: "TBD",
      priority: "high",
      color: "pink",
      assigneeId: "alex",
    });

    await new Promise((r) => setTimeout(r, 80));

    let snap = engine.getSnapshot();
    const blockedTask = snap.tasks.find((t) => t.id === task.id)!;
    expect(blockedTask.status).toBe("blocked");
    expect(blockedTask.escalationId).toBeTruthy();

    const esc = snap.escalations.find((e) => e.id === blockedTask.escalationId)!;
    expect(esc.status).toBe("pending");
    // Alex reports to Maya, Maya reports to CEO
    expect(esc.chain).toEqual(["Alex Rivera", "Maya Chen", "CEO"]);

    const maya = snap.employees.find((e) => e.id === "maya")!;
    expect(maya.attentionBeacon).toBe(true);

    // CEO resolves the escalation
    await engine.resolveEscalation(esc.id, esc.options[0]);
    await new Promise((r) => setTimeout(r, 80));

    snap = engine.getSnapshot();
    const finished = snap.tasks.find((t) => t.id === task.id)!;
    expect(finished.status).toBe("done");
    expect(finished.artifactFiles.length).toBeGreaterThan(0);
    expect(snap.employees.find((e) => e.id === "maya")!.attentionBeacon).toBe(false);

    engine.dispose();
  });

  it("hires a new employee and broadcasts a house-wide CEO shout to all employees", async () => {
    const ws = makeTempWorkspace();
    const config = new ProviderConfigStore({}, { detectCodexCli: false });
    let shoutFired = false;
    const engine = new HouseEngine(config, ws, {
      stepDelayMs: 0,
      seedInitialWorld: true,
      callbacks: {
        onShout: () => {
          shoutFired = true;
        },
      },
    });

    const newEmp = engine.hireEmployee({
      name: "Jordan Kim",
      role: "Staff AI Engineer",
      department: "engineering",
      managerId: "maya",
      provider: "verda",
      model: "kimi-k3-1-pro",
    });

    expect(engine.getSnapshot().employees.some((e) => e.id === newEmp.id)).toBe(true);

    const res = await engine.handleCeoTalk({
      message: "Everyone pause and focus on the launch demo!",
      mode: "shout",
    });

    expect(shoutFired).toBe(true);
    expect(res.replies.length).toBe(5); // 4 initial + Jordan

    engine.dispose();
  });

  it("adds and removes models on the Model Table and reassigns affected employees", () => {
    const ws = makeTempWorkspace();
    const config = new ProviderConfigStore({}, { detectCodexCli: false });
    const engine = new HouseEngine(config, ws, { stepDelayMs: 0, seedInitialWorld: true });

    expect(engine.getSnapshot().models.map((m) => m.id)).toEqual(["model_kimi", "model_chatgpt"]);

    const added = engine.addModelToTable({
      label: "DeepSeek V4.1 Flash",
      provider: "verda",
      modelId: "deepseek-4-1-flash-1017",
      accentColor: "#e8a848",
    });
    expect(engine.getSnapshot().models.length).toBe(3);

    // Removing model_kimi reassigns Maya (who started on model_kimi) to model_chatgpt
    expect(engine.removeModelFromTable("model_kimi")).toBe(true);
    const snap = engine.getSnapshot();
    expect(snap.models.some((m) => m.id === "model_kimi")).toBe(false);
    expect(snap.employees.find((e) => e.id === "maya")?.modelEntryId).toBe("model_chatgpt");
    expect(snap.models.some((m) => m.id === added.id)).toBe(true);

    engine.dispose();
  });
});
