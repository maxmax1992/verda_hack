import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ServerWebSocket } from "bun";
import type { ActiveModel, ClientWsMessage, ProviderConfigUpdate, ServerWsMessage } from "../shared/types";
import { ProviderConfigStore } from "./config";
import { HouseEngine, type CreateTaskInput, type HireEmployeeInput } from "./engine";
import { testProviderConnection } from "./providers";
import { synthesizeSpeech, transcribeAudioBlob } from "./providers/audio";
import { WorkspaceStore } from "./workspace";

const PORT = Number(process.env.PORT ?? 3001);
const DIST_DIR = resolve(process.cwd(), "dist");

const configStore = new ProviderConfigStore();
const workspace = new WorkspaceStore();
const wsClients = new Set<ServerWebSocket<unknown>>();

function broadcast(msg: ServerWsMessage) {
  const payload = JSON.stringify(msg);
  for (const ws of wsClients) {
    try {
      ws.send(payload);
    } catch {
      wsClients.delete(ws);
    }
  }
}

export const engine = new HouseEngine(configStore, workspace, {
  callbacks: {
    onSnapshot: (snapshot) => broadcast({ type: "snapshot", payload: snapshot }),
    onShout: (shout) => broadcast({ type: "shout", payload: shout }),
    onToast: (level, text) => broadcast({ type: "toast", payload: { level, text } }),
  },
});

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization",
    },
  });
}

async function readJson<T>(req: Request): Promise<T> {
  return (await req.json()) as T;
}

export async function handleApiRequest(req: Request, url: URL): Promise<Response> {
  if (req.method === "OPTIONS") {
    return json({ ok: true });
  }

  const path = url.pathname;

  try {
    if (path === "/api/health" && req.method === "GET") {
      return json({ ok: true, time: Date.now() });
    }

    if (path === "/api/state" && req.method === "GET") {
      return json(engine.getSnapshot());
    }

    // Tasks (Kanban Post-its)
    if (path === "/api/tasks" && req.method === "POST") {
      const body = await readJson<CreateTaskInput>(req);
      if (!body.title || !body.title.trim()) {
        return json({ error: "Task title is required" }, 400);
      }
      const task = engine.createTask(body);
      return json(task, 201);
    }

    const taskMatch = path.match(/^\/api\/tasks\/([^/]+)$/);
    if (taskMatch) {
      const taskId = decodeURIComponent(taskMatch[1]);
      if (req.method === "PATCH") {
        const body = await readJson<Record<string, unknown>>(req);
        const updated = engine.updateTask(taskId, body);
        if (!updated) return json({ error: "Task not found" }, 404);
        return json(updated);
      }
      if (req.method === "DELETE") {
        const ok = engine.deleteTask(taskId);
        return ok ? json({ ok: true }) : json({ error: "Task not found" }, 404);
      }
    }

    // Employees (Team & Steering)
    if (path === "/api/employees" && req.method === "POST") {
      const body = await readJson<HireEmployeeInput>(req);
      if (!body.name?.trim() || !body.role?.trim()) {
        return json({ error: "Employee name and role are required" }, 400);
      }
      const emp = engine.hireEmployee(body);
      return json(emp, 201);
    }

    const empSteerMatch = path.match(/^\/api\/employees\/([^/]+)\/steer$/);
    if (empSteerMatch && req.method === "POST") {
      const empId = decodeURIComponent(empSteerMatch[1]);
      const body = await readJson<{ message: string }>(req);
      if (!body.message?.trim()) return json({ error: "Message is required" }, 400);
      const res = await engine.steerEmployee(empId, body.message, "direct");
      if (!res) return json({ error: "Employee not found" }, 404);
      return json(res);
    }

    const empMatch = path.match(/^\/api\/employees\/([^/]+)$/);
    if (empMatch && req.method === "PATCH") {
      const empId = decodeURIComponent(empMatch[1]);
      const body = await readJson<Record<string, unknown>>(req);
      const updated = engine.updateEmployee(empId, body);
      if (!updated) return json({ error: "Employee not found" }, 404);
      return json(updated);
    }

    // Escalations
    const escMatch = path.match(/^\/api\/escalations\/([^/]+)\/resolve$/);
    if (escMatch && req.method === "POST") {
      const escId = decodeURIComponent(escMatch[1]);
      const body = await readJson<{ resolution: string }>(req);
      if (!body.resolution?.trim()) return json({ error: "Resolution is required" }, 400);
      const resolved = await engine.resolveEscalation(escId, body.resolution);
      if (!resolved) return json({ error: "Escalation not found or already resolved" }, 404);
      return json(resolved);
    }

    // CEO Voice / Shout / Proximity talk
    if (path === "/api/ceo/talk" && req.method === "POST") {
      const body = await readJson<{
        message: string;
        mode?: "shout" | "proximity";
        ceoPos?: { x: number; z: number };
        targetEmployeeId?: string;
      }>(req);
      if (!body.message?.trim()) return json({ error: "Message is required" }, 400);
      const result = await engine.handleCeoTalk({
        message: body.message,
        mode: body.mode ?? "proximity",
        ceoPos: body.ceoPos,
        targetEmployeeId: body.targetEmployeeId,
      });
      return json(result);
    }

    // Workspace files (inspect real agent artifacts)
    if (path === "/api/workspace" && req.method === "GET") {
      return json({ files: workspace.listFiles() });
    }

    if (path.startsWith("/api/workspace/") && req.method === "GET") {
      const rel = decodeURIComponent(path.slice("/api/workspace/".length));
      const content = workspace.readArtifact(rel);
      if (content === null) return json({ error: "File not found" }, 404);
      return json({ path: rel, content });
    }

    // Model Table Roster (Add / Remove Active Models)
    if (path === "/api/models" && req.method === "GET") {
      return json({ models: configStore.listModels() });
    }

    if (path === "/api/models" && req.method === "POST") {
      const body = await readJson<Omit<ActiveModel, "id"> & { id?: string }>(req);
      if (!body.label?.trim() || !body.provider) {
        return json({ error: "Model label and provider are required" }, 400);
      }
      const added = engine.addModelToTable({
        id: body.id,
        label: body.label,
        provider: body.provider,
        modelId: body.modelId || "default",
        accentColor: body.accentColor || "#e8a848",
        notes: body.notes,
      });
      return json(added, 201);
    }

    const modelMatch = path.match(/^\/api\/models\/([^/]+)$/);
    if (modelMatch && req.method === "DELETE") {
      const modelId = decodeURIComponent(modelMatch[1]);
      const ok = engine.removeModelFromTable(modelId);
      return ok ? json({ ok: true }) : json({ error: "Model not found" }, 404);
    }

    // Provider configuration & testing
    if (path === "/api/providers" && req.method === "GET") {
      return json(configStore.getPublic());
    }

    if (path === "/api/providers" && req.method === "POST") {
      const body = await readJson<ProviderConfigUpdate>(req);
      const updated = configStore.update(body);
      broadcast({ type: "snapshot", payload: engine.getSnapshot() });
      return json(updated);
    }

    if (path === "/api/providers/test" && req.method === "POST") {
      const body = await readJson<{ provider: "verda" | "codex" | "openai" | "eve"; model?: string }>(req);
      const res = await testProviderConnection(body.provider, configStore, body.model);
      return json(res);
    }

    // Audio transcription (Whisper) & TTS
    if (path === "/api/audio/transcribe" && req.method === "POST") {
      const form = await req.formData();
      const file = form.get("audio");
      if (!(file instanceof Blob)) {
        return json({ error: "Missing 'audio' file field" }, 400);
      }
      const result = await transcribeAudioBlob(
        file,
        "name" in file && typeof file.name === "string" ? file.name : "voice.webm",
        configStore
      );
      return json(result);
    }

    if (path === "/api/audio/tts" && req.method === "POST") {
      const body = await readJson<{ text: string; voice?: string }>(req);
      if (!body.text?.trim()) return json({ error: "Text is required" }, 400);
      const buf = await synthesizeSpeech(body.text, body.voice ?? "alloy", configStore);
      return new Response(buf, {
        status: 200,
        headers: {
          "Content-Type": "audio/mpeg",
          "Access-Control-Allow-Origin": "*",
        },
      });
    }

    return json({ error: "Not found" }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
}

if (import.meta.main) {
  const server = Bun.serve({
    port: PORT,
    async fetch(req, srv) {
      const url = new URL(req.url);

      if (url.pathname === "/ws") {
        if (srv.upgrade(req)) {
          return undefined;
        }
        return new Response("WebSocket upgrade failed", { status: 400 });
      }

      if (url.pathname.startsWith("/api/")) {
        return handleApiRequest(req, url);
      }

      // Production static serving from dist/
      if (existsSync(DIST_DIR)) {
        const cleanPath = url.pathname === "/" ? "index.html" : url.pathname.replace(/^\/+/, "");
        const candidate = join(DIST_DIR, cleanPath);
        if (existsSync(candidate) && Bun.file(candidate).size > 0) {
          return new Response(Bun.file(candidate));
        }
        const indexFile = join(DIST_DIR, "index.html");
        if (existsSync(indexFile)) {
          return new Response(Bun.file(indexFile));
        }
      }

      return new Response("Founder House API running. Start client with `bun run dev`.", { status: 200 });
    },
    websocket: {
      open(ws) {
        wsClients.add(ws);
        const snap: ServerWsMessage = { type: "snapshot", payload: engine.getSnapshot() };
        ws.send(JSON.stringify(snap));
      },
      message(_ws, raw) {
        try {
          const parsed = JSON.parse(String(raw)) as ClientWsMessage;
          if (parsed.type === "ceo_pose" && parsed.payload) {
            engine.updateCeoPose(parsed.payload);
          }
        } catch {
          // ignore malformed messages
        }
      },
      close(ws) {
        wsClients.delete(ws);
      },
    },
  });

  console.log(`Founder House backend listening on http://127.0.0.1:${server.port}`);
}
