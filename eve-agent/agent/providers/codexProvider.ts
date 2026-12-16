import { execFile } from "node:child_process";
import { existsSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface CodexProviderOptions {
  model?: string;
  reasoningEffort?: "low" | "medium" | "high";
}

function buildCleanEnv(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  // Keep Verda's OPENAI_* snippet from overriding local ChatGPT OAuth in Codex CLI
  delete env.OPENAI_API_KEY;
  delete env.OPENAI_BASE_URL;
  return env;
}

function flattenMessages(prompt: Array<{ role: string; content: unknown }>): string {
  return prompt
    .map((msg) => {
      if (typeof msg.content === "string") return `${msg.role.toUpperCase()}: ${msg.content}`;
      if (Array.isArray(msg.content)) {
        const text = msg.content
          .map((part) => (part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text) : ""))
          .filter(Boolean)
          .join("\n");
        return `${msg.role.toUpperCase()}: ${text}`;
      }
      return `${msg.role.toUpperCase()}: ${String(msg.content ?? "")}`;
    })
    .join("\n\n");
}

function runCodexCli(promptText: string, opts: CodexProviderOptions): Promise<string> {
  const outFile = join(tmpdir(), `eve-codex-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.txt`);
  const args = [
    "exec",
    "--ephemeral",
    "--ignore-user-config",
    "--ignore-rules",
    "--skip-git-repo-check",
    "-s",
    "read-only",
    "-c",
    `model_reasoning_effort="${opts.reasoningEffort ?? "low"}"`,
    "--color",
    "never",
    "-o",
    outFile,
  ];
  if (opts.model && opts.model !== "default") {
    args.push("-m", opts.model);
  }
  args.push("-");

  return new Promise((resolve, reject) => {
    const child = execFile("codex", args, { env: buildCleanEnv(), timeout: 45_000 }, (err, _stdout, stderr) => {
      const output = existsSync(outFile) ? readFileSync(outFile, "utf8").trim() : "";
      if (existsSync(outFile)) {
        try {
          unlinkSync(outFile);
        } catch {
          // ignore
        }
      }
      if (err && !output) {
        reject(new Error(`codex CLI failed: ${stderr || err.message}`));
        return;
      }
      resolve(output);
    });
    child.stdin?.end(promptText);
  });
}

/**
 * Custom AI SDK LanguageModel bridge that routes Vercel Eve turns through
 * the locally authenticated ChatGPT Codex CLI (`codex exec`).
 */
export function createCodexProvider(opts: CodexProviderOptions = {}) {
  const modelId = opts.model ?? process.env.CODEX_MODEL ?? "default";

  return {
    specificationVersion: "v2" as const,
    provider: "codex-cli",
    modelId,
    supportedUrls: {},

    async doGenerate(callOpts: { prompt: Array<{ role: string; content: unknown }> }) {
      const text = await runCodexCli(flattenMessages(callOpts.prompt), {
        model: modelId,
        reasoningEffort: opts.reasoningEffort,
      });
      return {
        content: [{ type: "text" as const, text }],
        finishReason: "stop" as const,
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
        warnings: [],
      };
    },

    async doStream(callOpts: { prompt: Array<{ role: string; content: unknown }> }) {
      const text = await runCodexCli(flattenMessages(callOpts.prompt), {
        model: modelId,
        reasoningEffort: opts.reasoningEffort,
      });
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "text-start", id: "codex-0" });
          controller.enqueue({ type: "text-delta", id: "codex-0", delta: text });
          controller.enqueue({ type: "text-end", id: "codex-0" });
          controller.enqueue({
            type: "finish",
            finishReason: "stop",
            usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
          });
          controller.close();
        },
      });
      return { stream };
    },
  };
}
