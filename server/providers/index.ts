import type { ProviderConfigStore } from "../config";
import type { AgentActionResult, AgentContext } from "./types";
import { runCodexTurn, testCodexProvider } from "./codex";
import { runDemoTurn } from "./demo";
import { runEveTurn, testEveProvider } from "./eve";
import { runOpenAICompatTurn, testOpenAICompatProvider } from "./openaiCompat";

export async function runAgentTurn(
  ctx: AgentContext,
  configStore: ProviderConfigStore
): Promise<{ result: AgentActionResult; fallbackError?: string }> {
  const fallback = runDemoTurn(ctx);
  const secrets = configStore.getSecrets();

  // If the employee is assigned to an ActiveModel from the Model Table, use its provider & modelId
  const tableEntry = configStore.getModel(ctx.employee.modelEntryId);
  const effectiveProviderPref = tableEntry ? tableEntry.provider : ctx.employee.provider;
  const effectiveModelOverride = tableEntry ? tableEntry.modelId : ctx.employee.model;
  const resolved = configStore.resolveProvider(effectiveProviderPref);

  const effectiveCtx: AgentContext =
    effectiveModelOverride && effectiveModelOverride !== ctx.employee.model
      ? {
          ...ctx,
          employee: { ...ctx.employee, model: effectiveModelOverride },
        }
      : ctx;

  if (resolved === "demo") {
    return { result: fallback };
  }

  try {
    if (resolved === "verda") {
      const result = await runOpenAICompatTurn(
        effectiveCtx,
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

    if (resolved === "codex") {
      const result = await runCodexTurn(effectiveCtx, secrets.codexModel, fallback);
      return { result };
    }

    if (resolved === "openai") {
      const result = await runOpenAICompatTurn(
        effectiveCtx,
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
        effectiveCtx,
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
  provider: "verda" | "codex" | "openai" | "eve",
  configStore: ProviderConfigStore,
  modelOverride?: string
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
      model: modelOverride?.trim() || secrets.verdaModel,
    });
  }

  if (provider === "codex") {
    return testCodexProvider(modelOverride?.trim() || secrets.codexModel);
  }

  if (provider === "openai") {
    if (!secrets.openaiApiKey) {
      return { ok: false, latencyMs: 0, message: "No OpenAI / ChatGPT API key configured" };
    }
    return testOpenAICompatProvider({
      providerId: "openai",
      baseUrl: secrets.openaiBaseUrl,
      apiKey: secrets.openaiApiKey,
      model: modelOverride?.trim() || secrets.openaiModel,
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
