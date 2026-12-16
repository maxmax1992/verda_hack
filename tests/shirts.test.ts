import { describe, expect, it } from "bun:test";
import type { ActiveModel, Employee, ProviderConfigPublic } from "../shared/types";
import {
  getShirtStyleKey,
  isOpenAIModel,
  isVerdaModel,
  OPENAI_SHIRT_COLOR,
  resolveEmployeeShirtStyle,
  VERDA_SHIRT_COLOR,
} from "../src/game/shirts";

const BASE_PROVIDERS: ProviderConfigPublic = {
  defaultProvider: "auto",
  verdaConfigured: false,
  verdaBaseUrl: "https://inference.verda.com/v1",
  verdaModel: "kimi-k3-1-pro",
  codexAvailable: false,
  codexModel: "default",
  openaiConfigured: false,
  openaiBaseUrl: "https://api.openai.com/v1",
  openaiModel: "gpt-4o",
  eveConfigured: false,
  eveBaseUrl: "http://127.0.0.1:3030",
  audioTranscriptionAvailable: false,
  ttsAvailable: false,
};

const MODELS: ActiveModel[] = [
  {
    id: "model_kimi",
    label: "Kimi K3.1 Pro",
    provider: "verda",
    modelId: "kimi-k3-1-pro",
    accentColor: "#3fb594",
  },
  {
    id: "model_chatgpt",
    label: "ChatGPT",
    provider: "codex",
    modelId: "default",
    accentColor: "#55b2e8",
  },
];

function makeEmployee(
  patch: Partial<Pick<Employee, "provider" | "model" | "modelEntryId" | "avatarColor">>
): Pick<Employee, "provider" | "model" | "modelEntryId" | "avatarColor"> {
  return {
    provider: "auto",
    avatarColor: "#2f6f6d",
    ...patch,
  };
}

describe("T-shirt model classification", () => {
  it("identifies Verda models including Kimi, DeepSeek, and GLM", () => {
    expect(isVerdaModel("kimi-k3-1-pro")).toBe(true);
    expect(isVerdaModel("moonshotai/kimi-k2")).toBe(true);
    expect(isVerdaModel("deepseek-4-1-flash-1017")).toBe(true);
    expect(isVerdaModel("glm-5-4")).toBe(true);
    expect(isVerdaModel("gpt-5-codex")).toBe(false);
  });

  it("identifies OpenAI & Codex models", () => {
    expect(isOpenAIModel("gpt-5-codex")).toBe(true);
    expect(isOpenAIModel("codex-mini")).toBe(true);
    expect(isOpenAIModel("gpt-4o-mini")).toBe(true);
    expect(isOpenAIModel("o3-mini")).toBe(true);
    expect(isOpenAIModel("o4-mini")).toBe(true);
    expect(isOpenAIModel("kimi-k3-1-pro")).toBe(false);
  });
});

describe("resolveEmployeeShirtStyle", () => {
  it("assigns Verda Kimi T-shirt to Verda / Kimi employees", () => {
    const maya = makeEmployee({
      provider: "verda",
      model: "kimi-k3-1-pro",
      modelEntryId: "model_kimi",
    });
    const style = resolveEmployeeShirtStyle(maya, BASE_PROVIDERS, MODELS);
    expect(style.brand).toBe("verda");
    expect(style.modelLabel).toBe("KIMI");
    expect(style.baseColor).toBe(VERDA_SHIRT_COLOR);
  });

  it("assigns OpenAI Codex T-shirt to Codex employees", () => {
    const alex = makeEmployee({
      provider: "codex",
      model: "default",
      modelEntryId: "model_chatgpt",
    });
    const style = resolveEmployeeShirtStyle(alex, BASE_PROVIDERS, MODELS);
    expect(style.brand).toBe("openai");
    expect(style.modelLabel).toBe("CODEX");
    expect(style.baseColor).toBe(OPENAI_SHIRT_COLOR);
  });

  it("assigns OpenAI T-shirt with model badge for OpenAI models", () => {
    const gptEmp = makeEmployee({ provider: "openai", model: "gpt-4o-mini" });
    const style = resolveEmployeeShirtStyle(gptEmp, BASE_PROVIDERS, MODELS);
    expect(style.brand).toBe("openai");
    expect(style.modelLabel).toBe("GPT-4O");
    expect(style.baseColor).toBe(OPENAI_SHIRT_COLOR);

    const codexEmp = makeEmployee({ provider: "openai", model: "gpt-5-codex" });
    const codexStyle = resolveEmployeeShirtStyle(codexEmp, BASE_PROVIDERS, MODELS);
    expect(codexStyle.brand).toBe("openai");
    expect(codexStyle.modelLabel).toBe("CODEX");
  });

  it("respects explicit model overrides even when provider is auto", () => {
    const kimiAuto = makeEmployee({ provider: "auto", model: "kimi-k2" });
    expect(resolveEmployeeShirtStyle(kimiAuto, BASE_PROVIDERS, MODELS)).toMatchObject({
      brand: "verda",
      modelLabel: "KIMI",
    });

    const codexAuto = makeEmployee({ provider: "auto", model: "codex" });
    expect(resolveEmployeeShirtStyle(codexAuto, BASE_PROVIDERS, MODELS)).toMatchObject({
      brand: "openai",
      modelLabel: "CODEX",
    });
  });

  it("resolves auto employees via Model Table entry or global provider config", () => {
    const byEntry = makeEmployee({ provider: "auto", modelEntryId: "model_kimi" });
    expect(resolveEmployeeShirtStyle(byEntry, BASE_PROVIDERS, MODELS)).toMatchObject({
      brand: "verda",
      modelLabel: "KIMI",
    });

    const byVerdaGlobal = makeEmployee({ provider: "auto" });
    expect(
      resolveEmployeeShirtStyle(byVerdaGlobal, { ...BASE_PROVIDERS, verdaConfigured: true }, MODELS)
    ).toMatchObject({
      brand: "verda",
      modelLabel: "KIMI",
    });

    const byCodexGlobal = makeEmployee({ provider: "auto" });
    expect(
      resolveEmployeeShirtStyle(byCodexGlobal, { ...BASE_PROVIDERS, codexAvailable: true }, MODELS)
    ).toMatchObject({
      brand: "openai",
      modelLabel: "CODEX",
    });
  });

  it("falls back to personal solid T-shirt for demo and eve employees", () => {
    const demoEmp = makeEmployee({ provider: "demo", avatarColor: "#c85a32" });
    const style = resolveEmployeeShirtStyle(demoEmp, BASE_PROVIDERS, MODELS);
    expect(style.brand).toBe("default");
    expect(style.modelLabel).toBeNull();
    expect(style.baseColor).toBe("#c85a32");

    const eveEmp = makeEmployee({ provider: "eve", avatarColor: "#7e4b8b" });
    expect(resolveEmployeeShirtStyle(eveEmp, BASE_PROVIDERS, MODELS).brand).toBe("default");
  });

  it("produces distinct cache keys when brand or model badge changes", () => {
    const verdaKimi = resolveEmployeeShirtStyle(
      makeEmployee({ provider: "verda", model: "kimi-k3-1-pro" }),
      BASE_PROVIDERS,
      MODELS
    );
    const verdaDeepseek = resolveEmployeeShirtStyle(
      makeEmployee({ provider: "verda", model: "deepseek-4-1-flash-1017" }),
      BASE_PROVIDERS,
      MODELS
    );
    const openaiCodex = resolveEmployeeShirtStyle(
      makeEmployee({ provider: "codex", model: "default" }),
      BASE_PROVIDERS,
      MODELS
    );
    expect(getShirtStyleKey(verdaKimi)).not.toBe(getShirtStyleKey(verdaDeepseek));
    expect(getShirtStyleKey(verdaKimi)).not.toBe(getShirtStyleKey(openaiCodex));
  });
});
