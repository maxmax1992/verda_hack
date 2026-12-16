import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentActionResult, AgentContext } from "./types";
import { buildAgentPrompt, parseAgentJson } from "./prompt";

function buildCleanCodexEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined) continue;
    // Strip Verda-redirected OpenAI variables so Codex uses local ChatGPT OAuth login
    if (k === "OPENAI_API_KEY" || k === "OPENAI_BASE_URL") continue;
    env[k] = v;
  }
  return env;
}

async function execCodexPrompt(prompt: string, model?: string, timeoutMs = 45_000): Promise<string> {
  const outFile = join(
    tmpdir(),
    `founder-house-codex-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.txt`
  );

  const args = [
    "codex",
    "exec",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "--skip-git-repo-check",
    "-s",
    "read-only",
    "-c",
    'model_reasoning_effort="low"',
    "--color",
    "never",
    "-o",
    outFile,
  ];

  if (model && model !== "default") {
    args.push("-m", model);
  }
  args.push("-");

  const proc = Bun.spawn(args, {
    stdin: new Blob([prompt]),
    stdout: "pipe",
    stderr: "pipe",
    env: buildCleanCodexEnv(),
  });

  const timer = setTimeout(() => {
    try {
      proc.kill();
    } catch {
      // ignore
    }
  }, timeoutMs);

  try {
    const exitCode = await proc.exited;
    const output = existsSync(outFile) ? readFileSync(outFile, "utf8").trim() : "";
    if (exitCode !== 0 && !output) {
      const stderr = await new Response(proc.stderr).text().catch(() => "");
      throw new Error(`codex exec exited ${exitCode}: ${stderr.slice(0, 180)}`);
    }
    return output;
  } finally {
    clearTimeout(timer);
    if (existsSync(outFile)) {
      try {
        unlinkSync(outFile);
      } catch {
        // ignore
      }
    }
  }
}

export async function runCodexTurn(
  ctx: AgentContext,
  defaultModel: string,
  fallback: AgentActionResult
): Promise<AgentActionResult> {
  const { system, user } = buildAgentPrompt(ctx);
  const prompt = `${system}\n\n---\n${user}`;
  const model = ctx.employee.model?.trim() || defaultModel;
  const raw = await execCodexPrompt(prompt, model);
  if (!raw) {
    throw new Error("codex exec returned empty output");
  }
  return parseAgentJson(raw, "codex", fallback);
}

export async function testCodexProvider(model = "default"): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();
  if (!Bun.which("codex")) {
    return { ok: false, latencyMs: 0, message: "codex CLI not found in PATH" };
  }
  try {
    const out = await execCodexPrompt("Reply with the single word OK.", model, 25_000);
    const latencyMs = Date.now() - started;
    return {
      ok: true,
      latencyMs,
      message: `Connected via ChatGPT Codex (${out.slice(0, 24)}, ${latencyMs}ms)`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      message: err instanceof Error ? err.message : String(err),
    };
  }
}
