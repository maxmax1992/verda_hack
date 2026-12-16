import type { AgentActionResult, AgentContext } from "./types";
import { buildAgentPrompt, parseAgentJson } from "./prompt";

export interface OpenAICompatOptions {
  providerId: "verda" | "openai";
  baseUrl: string;
  apiKey: string;
  model: string;
}

/**
 * Kimi reasoning models (kimi-k3-1-pro, kimi-k3.1-pro, kimi-k2.5) and OpenAI reasoning series
 * reject custom `temperature` values with HTTP 400. Omit sampling overrides for them.
 */
function usesFixedReasoningSampling(modelId: string): boolean {
  const m = modelId.toLowerCase();
  return (
    m.includes("kimi") ||
    m.startsWith("o1") ||
    m.startsWith("o3") ||
    m.startsWith("o4") ||
    m.startsWith("gpt-5") ||
    m.startsWith("gpt-6")
  );
}

export async function runOpenAICompatTurn(
  ctx: AgentContext,
  opts: OpenAICompatOptions,
  fallback: AgentActionResult
): Promise<AgentActionResult> {
  const { system, user } = buildAgentPrompt(ctx);
  const url = `${opts.baseUrl}/chat/completions`;
  const model = ctx.employee.model?.trim() || opts.model;
  const isReasoning = usesFixedReasoningSampling(model);

  const body: Record<string, unknown> = {
    model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    // Reasoning models spend tokens on `reasoning_content` before emitting JSON `content`
    max_tokens: isReasoning ? 2400 : 1000,
  };

  if (!isReasoning) {
    body.temperature = 0.4;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 35_000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      const sanitized = errText.replace(/(?:sk|dc)-[a-zA-Z0-9_*.-]+/g, "***").slice(0, 140);
      throw new Error(`${opts.providerId} API ${res.status}: ${sanitized}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{
        message?: { content?: string | null; reasoning_content?: string | null };
      }>;
    };
    const msg = data.choices?.[0]?.message;
    const content = (msg?.content ?? "").trim();
    const reasoning = (msg?.reasoning_content ?? "").trim();

    if (!content) {
      throw new Error(`${opts.providerId} (${model}) returned empty content`);
    }

    const parsed = parseAgentJson(content, opts.providerId, fallback);
    if (reasoning && parsed.thought === fallback.thought) {
      parsed.thought = reasoning.replace(/\s+/g, " ").slice(0, 220);
    }
    return parsed;
  } finally {
    clearTimeout(timer);
  }
}

export async function testOpenAICompatProvider(opts: OpenAICompatOptions): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18_000);
  const isReasoning = usesFixedReasoningSampling(opts.model);

  try {
    const body: Record<string, unknown> = {
      model: opts.model,
      messages: [{ role: "user", content: "Reply with the single word OK." }],
      max_tokens: isReasoning ? 256 : 12,
    };
    const res = await fetch(`${opts.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      const sanitized = txt.replace(/(?:sk|dc)-[a-zA-Z0-9_*.-]+/g, "***").slice(0, 140);
      return { ok: false, latencyMs, message: `HTTP ${res.status}: ${sanitized}` };
    }
    return { ok: true, latencyMs, message: `Connected (${opts.model}, ${latencyMs}ms)` };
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
