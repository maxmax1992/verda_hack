import type { AgentActionResult, AgentContext } from "./types";
import { buildAgentPrompt, parseAgentJson } from "./prompt";

export interface EveProviderOptions {
  baseUrl: string;
  apiKey?: string;
}

function buildHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return headers;
}

/**
 * Integrates with Vercel Eve's durable HTTP session API:
 * - POST /eve/v1/session (create or continue a per-employee session)
 * - GET  /eve/v1/session/:id/stream (read SSE or JSON response chunks)
 */
export async function runEveTurn(
  ctx: AgentContext,
  opts: EveProviderOptions,
  fallback: AgentActionResult
): Promise<AgentActionResult> {
  const { system, user } = buildAgentPrompt(ctx);
  const prompt = `${system}\n\n---\n${user}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);

  try {
    const createRes = await fetch(`${opts.baseUrl}/eve/v1/session`, {
      method: "POST",
      headers: buildHeaders(opts.apiKey),
      body: JSON.stringify({
        sessionId: ctx.employee.eveSessionId,
        continuationToken: ctx.employee.eveContinuationToken,
        message: prompt,
        metadata: {
          employeeId: ctx.employee.id,
          employeeName: ctx.employee.name,
          role: ctx.employee.role,
          taskId: ctx.task?.id ?? null,
        },
      }),
      signal: controller.signal,
    });

    if (!createRes.ok) {
      const errText = await createRes.text().catch(() => "");
      throw new Error(`Eve session error ${createRes.status}: ${errText.slice(0, 180)}`);
    }

    const sessionPayload = (await createRes.json()) as {
      id?: string;
      sessionId?: string;
      continuationToken?: string;
      output?: string;
      text?: string;
    };

    const sessionId = sessionPayload.sessionId ?? sessionPayload.id ?? ctx.employee.eveSessionId;
    let outputText = sessionPayload.output ?? sessionPayload.text ?? "";
    let continuationToken = sessionPayload.continuationToken ?? ctx.employee.eveContinuationToken;

    if (!outputText && sessionId) {
      const streamUrl = new URL(`${opts.baseUrl}/eve/v1/session/${encodeURIComponent(sessionId)}/stream`);
      if (continuationToken) {
        streamUrl.searchParams.set("continuationToken", continuationToken);
      }

      const streamRes = await fetch(streamUrl.toString(), {
        headers: buildHeaders(opts.apiKey),
        signal: controller.signal,
      });

      if (!streamRes.ok) {
        throw new Error(`Eve stream error ${streamRes.status}`);
      }

      const rawStream = await streamRes.text();
      const collected: string[] = [];

      for (const line of rawStream.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === "[DONE]") continue;
        try {
          const evt = JSON.parse(payload) as {
            text?: string;
            delta?: string;
            content?: string;
            continuationToken?: string;
          };
          if (evt.continuationToken) continuationToken = evt.continuationToken;
          if (typeof evt.delta === "string") collected.push(evt.delta);
          else if (typeof evt.text === "string") collected.push(evt.text);
          else if (typeof evt.content === "string") collected.push(evt.content);
        } catch {
          collected.push(payload);
        }
      }

      outputText = collected.join("") || rawStream;
    }

    const parsed = parseAgentJson(outputText, "eve", fallback);
    if (sessionId) {
      parsed.eveSession = { sessionId, continuationToken };
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export async function testEveProvider(opts: EveProviderOptions): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6_000);
  try {
    const res = await fetch(`${opts.baseUrl}/eve/v1/session`, {
      method: "OPTIONS",
      headers: buildHeaders(opts.apiKey),
      signal: controller.signal,
    }).catch(() =>
      fetch(opts.baseUrl, {
        method: "GET",
        headers: buildHeaders(opts.apiKey),
        signal: controller.signal,
      })
    );
    const latencyMs = Date.now() - started;
    if (res.status < 500) {
      return { ok: true, latencyMs, message: `Eve server reachable (${latencyMs}ms)` };
    }
    return { ok: false, latencyMs, message: `Eve server HTTP ${res.status}` };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}
