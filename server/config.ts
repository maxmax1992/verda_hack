import type {
  ProviderConfigPublic,
  ProviderConfigUpdate,
  ProviderId,
  ResolvedProviderId,
} from "../shared/types";

export interface RuntimeProviderSecrets {
  defaultProvider: ProviderId;
  verdaApiKey: string;
  verdaBaseUrl: string;
  verdaModel: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  eveBaseUrl: string;
  eveApiKey: string;
}

function parseProviderId(raw: string | undefined): ProviderId {
  if (raw === "demo" || raw === "verda" || raw === "openai" || raw === "eve" || raw === "auto") {
    return raw;
  }
  return "auto";
}

export class ProviderConfigStore {
  private config: RuntimeProviderSecrets;

  constructor(env: Record<string, string | undefined> = process.env) {
    this.config = {
      defaultProvider: parseProviderId(env.DEFAULT_PROVIDER),
      verdaApiKey: (env.VERDA_INFERENCE_API_KEY ?? env.VERDA_API_KEY ?? "").trim(),
      verdaBaseUrl: (env.VERDA_BASE_URL ?? "https://inference.verda.com/v1").trim().replace(/\/+$/, ""),
      verdaModel: (env.VERDA_MODEL ?? "deepseek-4-1-flash-1017").trim(),
      openaiApiKey: (env.OPENAI_API_KEY ?? env.CODEX_API_KEY ?? "").trim(),
      openaiBaseUrl: (env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").trim().replace(/\/+$/, ""),
      openaiModel: (env.OPENAI_MODEL ?? "gpt-4o-mini").trim(),
      eveBaseUrl: (env.EVE_BASE_URL ?? "").trim().replace(/\/+$/, ""),
      eveApiKey: (env.EVE_API_KEY ?? "").trim(),
    };
  }

  getSecrets(): Readonly<RuntimeProviderSecrets> {
    return this.config;
  }

  getPublic(): ProviderConfigPublic {
    return {
      defaultProvider: this.config.defaultProvider,
      verdaConfigured: this.config.verdaApiKey.length > 0,
      verdaBaseUrl: this.config.verdaBaseUrl,
      verdaModel: this.config.verdaModel,
      openaiConfigured: this.config.openaiApiKey.length > 0,
      openaiBaseUrl: this.config.openaiBaseUrl,
      openaiModel: this.config.openaiModel,
      eveConfigured: this.config.eveBaseUrl.length > 0,
      eveBaseUrl: this.config.eveBaseUrl || "http://127.0.0.1:3030",
      audioTranscriptionAvailable: this.config.openaiApiKey.length > 0,
      ttsAvailable: this.config.openaiApiKey.length > 0,
    };
  }

  update(patch: ProviderConfigUpdate): ProviderConfigPublic {
    if (patch.defaultProvider) {
      this.config.defaultProvider = parseProviderId(patch.defaultProvider);
    }
    if (typeof patch.verdaApiKey === "string") {
      this.config.verdaApiKey = patch.verdaApiKey.trim();
    }
    if (typeof patch.verdaBaseUrl === "string" && patch.verdaBaseUrl.trim()) {
      this.config.verdaBaseUrl = patch.verdaBaseUrl.trim().replace(/\/+$/, "");
    }
    if (typeof patch.verdaModel === "string" && patch.verdaModel.trim()) {
      this.config.verdaModel = patch.verdaModel.trim();
    }
    if (typeof patch.openaiApiKey === "string") {
      this.config.openaiApiKey = patch.openaiApiKey.trim();
    }
    if (typeof patch.openaiBaseUrl === "string" && patch.openaiBaseUrl.trim()) {
      this.config.openaiBaseUrl = patch.openaiBaseUrl.trim().replace(/\/+$/, "");
    }
    if (typeof patch.openaiModel === "string" && patch.openaiModel.trim()) {
      this.config.openaiModel = patch.openaiModel.trim();
    }
    if (typeof patch.eveBaseUrl === "string") {
      this.config.eveBaseUrl = patch.eveBaseUrl.trim().replace(/\/+$/, "");
    }
    if (typeof patch.eveApiKey === "string") {
      this.config.eveApiKey = patch.eveApiKey.trim();
    }
    return this.getPublic();
  }

  resolveProvider(preferred: ProviderId): ResolvedProviderId {
    const requested = preferred === "auto" ? this.config.defaultProvider : preferred;

    if (requested === "verda" && this.config.verdaApiKey) return "verda";
    if (requested === "openai" && this.config.openaiApiKey) return "openai";
    if (requested === "eve" && this.config.eveBaseUrl) return "eve";
    if (requested === "demo") return "demo";

    // Auto fallback chain: Eve -> Verda -> OpenAI/Codex -> Demo
    if (this.config.eveBaseUrl) return "eve";
    if (this.config.verdaApiKey) return "verda";
    if (this.config.openaiApiKey) return "openai";
    return "demo";
  }
}
