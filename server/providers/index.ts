import type { ProviderConfigStore } from "../config";
import type { AgentActionResult, AgentContext } from "./types";
import { runDemoTurn } from "./demo";
import { runOpenAICompatTurn, testOpenAICompatProvider } from "./openaiCompat";
import { runEveTurn, testEveProvider } from "./eve";

export async function runAgentTurn(
  ctx: AgentContext,
  configStore: ProviderConfigStore
): Promise<{ result: AgentActionResult; fallbackError?: string }> {
  const fallback = runDemoTurn(ctx);
  const resolved = configStore.resolveProvider(ctx.employee.provider);
  const secrets = configStore.getSecrets();

  if (resolved === "demo") {
    return { result: fallback };
  }

  try {
    if (resolved === "verda") {
      const result = await runOpenAICompatTurn(
        ctx,
        {
          providerId: "verda",
          baseUrl: secrets.verdaBaseUrl,
          apiKey: secrets.verdaApiKey,
          model: secrets.verdaModel,
        },
        fallback
      );
      return { result };
    }

    if (resolved === "openai") {
      const result = await runOpenAICompatTurn(
        ctx,
        {
          providerId: "openai",
          baseUrl: secrets.openaiBaseUrl,
          apiKey: secrets.openaiApiKey,
          model: secrets.openaiModel,
        },
        fallback
      );
      return { result };
    }

    if (resolved === "eve") {
      const result = await runEveTurn(
        ctx,
        {
          baseUrl: secrets.eveBaseUrl,
          apiKey: secrets.eveApiKey || undefined,
        },
        fallback
      );
      return { result };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { result: fallback, fallbackError: `${resolved} fallback -> demo (${message})` };
  }

  return { result: fallback };
}

export async function testProviderConnection(
  provider: "verda" | "openai" | "eve",
  configStore: ProviderConfigStore
): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  const secrets = configStore.getSecrets();
  if (provider === "verda") {
    if (!secrets.verdaApiKey) {
      return { ok: false, latencyMs: 0, message: "No Verda API key configured" };
    }
    return testOpenAICompatProvider({
      providerId: "verda",
      baseUrl: secrets.verdaBaseUrl,
      apiKey: secrets.verdaApiKey,
      model: secrets.verdaModel,
    });
  }

  if (provider === "openai") {
    if (!secrets.openaiApiKey) {
      return { ok: false, latencyMs: 0, message: "No OpenAI / Codex API key configured" };
    }
    return testOpenAICompatProvider({
      providerId: "openai",
      baseUrl: secrets.openaiBaseUrl,
      apiKey: secrets.openaiApiKey,
      model: secrets.openaiModel,
    });
  }

  if (!secrets.eveBaseUrl) {
    return { ok: false, latencyMs: 0, message: "No Eve server URL configured" };
  }
  return testEveProvider({
    baseUrl: secrets.eveBaseUrl,
    apiKey: secrets.eveApiKey || undefined,
  });
}
