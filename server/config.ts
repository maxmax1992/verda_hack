import type {
  ActiveModel,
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
  codexAvailable: boolean;
  codexModel: string;
  openaiApiKey: string;
  openaiBaseUrl: string;
  openaiModel: string;
  eveBaseUrl: string;
  eveApiKey: string;
}

function parseProviderId(raw: string | undefined): ProviderId {
  if (
    raw === "demo" ||
    raw === "verda" ||
    raw === "codex" ||
    raw === "openai" ||
    raw === "eve" ||
    raw === "auto"
  ) {
    return raw;
  }
  return "auto";
}

function normalizeOpenAiBaseUrl(raw: string | undefined, fallback: string): string {
  const cleaned = (raw ?? "").trim().replace(/\/+$/, "");
  if (!cleaned) return fallback;
  return cleaned.endsWith("/v1") ? cleaned : `${cleaned}/v1`;
}

function isPlaceholderOrTemplate(val: string): boolean {
  return !val || /^\$\{.+\}$/.test(val);
}

export function createInitialModelRoster(codexAvailable: boolean, openaiConfigured: boolean): ActiveModel[] {
  return [
    {
      id: "model_kimi",
      label: "Kimi K3.1 Pro",
      provider: "verda",
      modelId: "kimi-k3-1-pro",
      accentColor: "#3fb594",
      notes: "Verda Inference · 1M context reasoning model",
    },
    {
      id: "model_chatgpt",
      label: "ChatGPT",
      provider: codexAvailable ? "codex" : openaiConfigured ? "openai" : "codex",
      modelId: codexAvailable ? "default" : "gpt-4o",
      accentColor: "#55b2e8",
      notes: codexAvailable ? "Codex CLI (ChatGPT login)" : "OpenAI ChatGPT API",
    },
  ];
}

export class ProviderConfigStore {
  private config: RuntimeProviderSecrets;
  private models: ActiveModel[];

  constructor(
    env: Record<string, string | undefined> = process.env,
    opts?: { detectCodexCli?: boolean }
  ) {
    const verdaApiKey = (env.VERDA_INFERENCE_API_KEY ?? env.VERDA_API_KEY ?? "").trim();
    const verdaBaseUrl = normalizeOpenAiBaseUrl(
      env.VERDA_INFERENCE_BASE_URL ?? env.VERDA_BASE_URL,
      "https://inference.verda.com/v1"
    );
    const verdaModel = (env.VERDA_MODEL ?? env.ANTHROPIC_MODEL ?? "kimi-k3-1-pro").trim();

    // Detect if OPENAI_BASE_URL in .env was pointed at Verda by Verda's copy-paste snippet.
    // Keep OpenAI/ChatGPT API separate so Verda's dc_ key isn't mistaken for an api.openai.com key.
    const rawOpenAiBase = (env.OPENAI_BASE_URL ?? "").trim().replace(/\/+$/, "");
    const openAiPointsToVerda = rawOpenAiBase.includes("inference.verda.com");
    const explicitChatGptKey = (env.CHATGPT_API_KEY ?? "").trim();
    const rawOpenAiKey = (env.OPENAI_API_KEY ?? "").trim();
    const openaiApiKey = explicitChatGptKey
      ? explicitChatGptKey
      : openAiPointsToVerda || isPlaceholderOrTemplate(rawOpenAiKey) || rawOpenAiKey === verdaApiKey
        ? ""
        : rawOpenAiKey;
    const openaiBaseUrl = openAiPointsToVerda
      ? "https://api.openai.com/v1"
      : normalizeOpenAiBaseUrl(rawOpenAiBase, "https://api.openai.com/v1");

    const detectCodex = opts?.detectCodexCli !== false;
    const codexAvailable = detectCodex ? Boolean(Bun.which("codex")) : false;

    this.config = {
      defaultProvider: parseProviderId(env.DEFAULT_PROVIDER),
      verdaApiKey: isPlaceholderOrTemplate(verdaApiKey) ? "" : verdaApiKey,
      verdaBaseUrl,
      verdaModel,
      codexAvailable,
      codexModel: (env.CODEX_MODEL ?? "default").trim(),
      openaiApiKey,
      openaiBaseUrl,
      openaiModel: (env.OPENAI_MODEL ?? "gpt-4o").trim(),
      eveBaseUrl: (env.EVE_BASE_URL ?? "").trim().replace(/\/+$/, ""),
      eveApiKey: (env.EVE_API_KEY ?? "").trim(),
    };

    this.models = createInitialModelRoster(codexAvailable, openaiApiKey.length > 0);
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
      codexAvailable: this.config.codexAvailable,
      codexModel: this.config.codexModel,
      openaiConfigured: this.config.openaiApiKey.length > 0,
      openaiBaseUrl: this.config.openaiBaseUrl,
      openaiModel: this.config.openaiModel,
      eveConfigured: this.config.eveBaseUrl.length > 0,
      eveBaseUrl: this.config.eveBaseUrl || "http://127.0.0.1:3030",
      audioTranscriptionAvailable: this.config.openaiApiKey.length > 0,
      ttsAvailable: this.config.openaiApiKey.length > 0,
    };
  }

  listModels(): ActiveModel[] {
    return [...this.models];
  }

  getModel(id: string | undefined): ActiveModel | undefined {
    if (!id) return undefined;
    return this.models.find((m) => m.id === id);
  }

  addModel(input: Omit<ActiveModel, "id"> & { id?: string }): ActiveModel {
    const id = input.id?.trim() || `model_${Math.random().toString(36).slice(2, 8)}`;
    const existing = this.models.find(
      (m) => m.id === id || (m.provider === input.provider && m.modelId === input.modelId)
    );
    if (existing) {
      existing.label = input.label.trim() || existing.label;
      existing.accentColor = input.accentColor || existing.accentColor;
      existing.notes = input.notes ?? existing.notes;
      return existing;
    }

    const entry: ActiveModel = {
      id,
      label: input.label.trim(),
      provider: input.provider,
      modelId: input.modelId.trim() || "default",
      accentColor: input.accentColor || "#e8a848",
      notes: input.notes?.trim() || undefined,
    };
    this.models.push(entry);
    return entry;
  }

  removeModel(id: string): boolean {
    const idx = this.models.findIndex((m) => m.id === id);
    if (idx < 0) return false;
    this.models.splice(idx, 1);
    return true;
  }

  update(patch: ProviderConfigUpdate): ProviderConfigPublic {
    if (patch.defaultProvider) {
      this.config.defaultProvider = parseProviderId(patch.defaultProvider);
    }
    if (typeof patch.verdaApiKey === "string") {
      this.config.verdaApiKey = patch.verdaApiKey.trim();
    }
    if (typeof patch.verdaBaseUrl === "string" && patch.verdaBaseUrl.trim()) {
      this.config.verdaBaseUrl = normalizeOpenAiBaseUrl(patch.verdaBaseUrl, this.config.verdaBaseUrl);
    }
    if (typeof patch.verdaModel === "string" && patch.verdaModel.trim()) {
      this.config.verdaModel = patch.verdaModel.trim();
    }
    if (typeof patch.codexModel === "string" && patch.codexModel.trim()) {
      this.config.codexModel = patch.codexModel.trim();
    }
    if (typeof patch.openaiApiKey === "string") {
      this.config.openaiApiKey = patch.openaiApiKey.trim();
    }
    if (typeof patch.openaiBaseUrl === "string" && patch.openaiBaseUrl.trim()) {
      this.config.openaiBaseUrl = normalizeOpenAiBaseUrl(patch.openaiBaseUrl, this.config.openaiBaseUrl);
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
    if (requested === "codex" && this.config.codexAvailable) return "codex";
    if (requested === "openai" && this.config.openaiApiKey) return "openai";
    if (requested === "eve" && this.config.eveBaseUrl) return "eve";
    if (requested === "demo") return "demo";

    // Auto fallback chain: Eve -> Verda (Kimi) -> Codex CLI (ChatGPT) -> OpenAI API -> Demo
    if (this.config.eveBaseUrl) return "eve";
    if (this.config.verdaApiKey) return "verda";
    if (this.config.codexAvailable) return "codex";
    if (this.config.openaiApiKey) return "openai";
    return "demo";
  }
}
