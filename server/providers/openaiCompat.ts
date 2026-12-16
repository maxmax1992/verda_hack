import type { AgentActionResult, AgentContext } from "./types";
import { buildAgentPrompt, parseAgentJson } from "./prompt";

export interface OpenAICompatOptions {
  providerId: "verda" | "openai";
  baseUrl: string;
  apiKey: string;
  model: string;
}

export async function runOpenAICompatTurn(
  ctx: AgentContext,
  opts: OpenAICompatOptions,
  fallback: AgentActionResult
): Promise<AgentActionResult> {
  const { system, user } = buildAgentPrompt(ctx);
  const url = `${opts.baseUrl}/chat/completions`;

  const body: Record<string, unknown> = {
    model: ctx.employee.model?.trim() || opts.model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: 0.4,
    max_tokens: 900,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);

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
      const sanitized = errText.replace(/sk-[a-zA-Z0-9_*.-]+/g, "sk-***").slice(0, 140);
      throw new Error(`${opts.providerId} API ${res.status}: ${sanitized}`);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content ?? "";
    if (!content.trim()) {
      throw new Error(`${opts.providerId} returned empty message content`);
    }
    return parseAgentJson(content, opts.providerId, fallback);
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
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(`${opts.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify({
        model: opts.model,
        messages: [{ role: "user", content: "Reply with OK." }],
        max_tokens: 8,
      }),
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return { ok: false, latencyMs, message: `HTTP ${res.status}: ${txt.slice(0, 140)}` };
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
