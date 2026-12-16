import { defineAgent } from "eve";

// Configure Eve to route model calls through Vercel AI Gateway or BYOK
// (OpenAI / Codex or Verda Inference via OpenAI-compatible provider).
export default defineAgent({
  model: process.env.EVE_MODEL ?? "openai/gpt-4o-mini",
  reasoning: "medium",
});
