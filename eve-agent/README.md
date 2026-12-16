# Founder House — Eve Agent Starter (Verda Kimi + Codex Provider)

Filesystem-first [Vercel Eve](https://github.com/vercel/eve) runtime wired with both:

- **Verda Kimi (`kimi-k3-1-pro`)** via `@ai-sdk/openai-compatible` (`VERDA_INFERENCE_BASE_URL` + `VERDA_INFERENCE_API_KEY`)
- **ChatGPT Codex CLI provider** (`agent/providers/codexProvider.ts`) using your local `codex` ChatGPT login (`codex login status`)

## Quick start

```bash
cd eve-agent
bun install

# Run with Verda Kimi K3.1 Pro:
EVE_PROVIDER=verda bun run dev

# Or run with ChatGPT Codex CLI:
EVE_PROVIDER=codex bun run dev
```

Then in Founder House press `K` (or walk to the Model Table and press `E`):
- Set **Eve Server URL** to `http://127.0.0.1:3030`
- Add or assign an Eve model on the table.
