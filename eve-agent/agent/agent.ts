import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { defineAgent } from "eve";
import { createCodexProvider } from "./providers/codexProvider";

function normalizeBaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  return cleaned.endsWith("/v1") ? cleaned : `${cleaned}/v1`;
}

const verdaBaseUrl = normalizeBaseUrl(
  process.env.VERDA_INFERENCE_BASE_URL ?? process.env.VERDA_BASE_URL ?? "https://inference.verda.com"
);

const verdaProvider = createOpenAICompatible({
  name: "verda",
  baseURL: verdaBaseUrl,
  apiKey: process.env.VERDA_INFERENCE_API_KEY ?? "",
});

const selectedBackend = (process.env.EVE_PROVIDER ?? "verda").toLowerCase();

// Switch between Verda Kimi (kimi-k3-1-pro) and local ChatGPT Codex CLI via EVE_PROVIDER
const model =
  selectedBackend === "codex"
    ? createCodexProvider({ model: process.env.CODEX_MODEL ?? "default", reasoningEffort: "low" })
    : verdaProvider.chatModel(process.env.VERDA_MODEL ?? "kimi-k3-1-pro");

export default defineAgent({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  model: model as any,
  modelContextWindowTokens: 128000,
});
