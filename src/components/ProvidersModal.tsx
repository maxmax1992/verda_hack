import { useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, Plug, X, XCircle } from "lucide-react";
import type { ProviderConfigPublic, ProviderId } from "../../shared/types";
import { api } from "../lib/api";

interface ProvidersModalProps {
  config: ProviderConfigPublic;
  onClose: () => void;
}

export function ProvidersModal({ config, onClose }: ProvidersModalProps) {
  const [defaultProvider, setDefaultProvider] = useState<ProviderId>(config.defaultProvider);
  const [verdaApiKey, setVerdaApiKey] = useState("");
  const [verdaBaseUrl, setVerdaBaseUrl] = useState(config.verdaBaseUrl);
  const [verdaModel, setVerdaModel] = useState(config.verdaModel);
  const [codexModel, setCodexModel] = useState(config.codexModel);
  const [openaiApiKey, setOpenaiApiKey] = useState("");
  const [openaiBaseUrl, setOpenaiBaseUrl] = useState(config.openaiBaseUrl);
  const [openaiModel, setOpenaiModel] = useState(config.openaiModel);
  const [eveBaseUrl, setEveBaseUrl] = useState(config.eveConfigured ? config.eveBaseUrl : "");
  const [eveApiKey, setEveApiKey] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState("");
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>({});

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedNotice("");
    try {
      await api.updateProviders({
        defaultProvider,
        ...(verdaApiKey.trim() ? { verdaApiKey: verdaApiKey.trim() } : {}),
        verdaBaseUrl,
        verdaModel,
        codexModel,
        ...(openaiApiKey.trim() ? { openaiApiKey: openaiApiKey.trim() } : {}),
        openaiBaseUrl,
        openaiModel,
        eveBaseUrl,
        ...(eveApiKey.trim() ? { eveApiKey: eveApiKey.trim() } : {}),
      });
      setVerdaApiKey("");
      setOpenaiApiKey("");
      setEveApiKey("");
      setSavedNotice("Saved to live backend memory (keys are never written to git).");
    } finally {
      setSaving(false);
    }
  }

  async function handleTest(provider: "verda" | "codex" | "openai" | "eve") {
    setTestResults((p) => ({ ...p, [provider]: { ok: true, message: "Testing..." } }));
    try {
      const res = await api.testProvider(provider);
      setTestResults((p) => ({ ...p, [provider]: { ok: res.ok, message: res.message } }));
    } catch (err) {
      setTestResults((p) => ({
        ...p,
        [provider]: { ok: false, message: err instanceof Error ? err.message : String(err) },
      }));
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              <KeyRound size={20} color="#3fb594" />
              Agent Harness Providers & API Keys
            </h2>
            <p className="modal-sub">
              Plug in Verda Inference, OpenAI / Codex, or a running Vercel Eve server. Works out of the box in Demo mode too.
            </p>
          </div>
          <button className="btn sm" onClick={onClose}>
            <X size={16} /> Close
          </button>
        </div>

        <form
          onSubmit={handleSave}
          style={{ display: "flex", flexDirection: "column", minHeight: 0, flex: 1 }}
        >
        <div className="modal-body" style={{ flex: 1 }}>
          <div className="card">
            <div className="field">
              <label>Global Default Provider</label>
              <select
                className="select"
                value={defaultProvider}
                onChange={(e) => setDefaultProvider(e.target.value as ProviderId)}
              >
                <option value="auto">Auto (Eve → Verda Kimi → ChatGPT Codex → OpenAI API → Demo)</option>
                <option value="verda">Verda Inference (Kimi K3.1 Pro)</option>
                <option value="codex">ChatGPT (Local Codex CLI)</option>
                <option value="openai">OpenAI / ChatGPT API</option>
                <option value="eve">Vercel Eve Agent Runtime</option>
                <option value="demo">Local Zero-Key Demo Simulator</option>
              </select>
            </div>
          </div>

          {/* 1. Verda Inference */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>1. Verda Inference (OpenAI-compatible)</strong>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className={`provider-pill ${config.verdaConfigured ? "" : "demo"}`}>
                  {config.verdaConfigured ? "KEY SET" : "NOT SET"}
                </span>
                {config.verdaConfigured && (
                  <button
                    type="button"
                    className="btn sm danger"
                    onClick={() => void api.updateProviders({ verdaApiKey: "" })}
                  >
                    Clear
                  </button>
                )}
                <button type="button" className="btn sm" onClick={() => void handleTest("verda")}>
                  <Plug size={13} /> Test
                </button>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Verda API Key</label>
                <input
                  type="password"
                  className="input"
                  placeholder={config.verdaConfigured ? "•••••••• (leave blank to keep)" : "Paste VERDA_INFERENCE_API_KEY"}
                  value={verdaApiKey}
                  onChange={(e) => setVerdaApiKey(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Verda Model</label>
                <input
                  className="input"
                  value={verdaModel}
                  onChange={(e) => setVerdaModel(e.target.value)}
                  placeholder="deepseek-4-1-flash-1017 or kimi-k3-1-pro"
                />
              </div>
            </div>
            <div className="field">
              <label>Base URL</label>
              <input className="input" value={verdaBaseUrl} onChange={(e) => setVerdaBaseUrl(e.target.value)} />
            </div>
            {testResults.verda && (
              <div style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                {testResults.verda.ok ? <CheckCircle2 size={14} color="#3fb594" /> : <XCircle size={14} color="#e06b57" />}
                {testResults.verda.message}
              </div>
            )}
          </div>

          {/* 2. ChatGPT via Local Codex CLI */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>2. ChatGPT via Codex CLI (ChatGPT Login)</strong>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className={`provider-pill ${config.codexAvailable ? "" : "demo"}`}>
                  {config.codexAvailable ? "CLI READY" : "NOT FOUND"}
                </span>
                <button type="button" className="btn sm" onClick={() => void handleTest("codex")}>
                  <Plug size={13} /> Test
                </button>
              </div>
            </div>

            <div className="field">
              <label>Codex Model (leave "default" to use your ChatGPT account default)</label>
              <input
                className="input"
                value={codexModel}
                onChange={(e) => setCodexModel(e.target.value)}
                placeholder="default"
              />
            </div>
            {testResults.codex && (
              <div style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                {testResults.codex.ok ? <CheckCircle2 size={14} color="#3fb594" /> : <XCircle size={14} color="#e06b57" />}
                {testResults.codex.message}
              </div>
            )}
          </div>

          {/* 3. OpenAI API (+ Audio) */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>3. OpenAI API Key (Optional · Whisper Voice & TTS)</strong>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className={`provider-pill ${config.openaiConfigured ? "" : "demo"}`}>
                  {config.openaiConfigured ? "KEY SET" : "NOT SET"}
                </span>
                {config.openaiConfigured && (
                  <button
                    type="button"
                    className="btn sm danger"
                    onClick={() => void api.updateProviders({ openaiApiKey: "" })}
                  >
                    Clear
                  </button>
                )}
                <button type="button" className="btn sm" onClick={() => void handleTest("openai")}>
                  <Plug size={13} /> Test
                </button>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>OpenAI / Codex API Key</label>
                <input
                  type="password"
                  className="input"
                  placeholder={config.openaiConfigured ? "•••••••• (leave blank to keep)" : "Paste OPENAI_API_KEY"}
                  value={openaiApiKey}
                  onChange={(e) => setOpenaiApiKey(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Model</label>
                <input
                  className="input"
                  value={openaiModel}
                  onChange={(e) => setOpenaiModel(e.target.value)}
                  placeholder="gpt-4o-mini or gpt-5-codex"
                />
              </div>
            </div>
            <div className="field">
              <label>Base URL</label>
              <input className="input" value={openaiBaseUrl} onChange={(e) => setOpenaiBaseUrl(e.target.value)} />
            </div>
            {testResults.openai && (
              <div style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                {testResults.openai.ok ? <CheckCircle2 size={14} color="#3fb594" /> : <XCircle size={14} color="#e06b57" />}
                {testResults.openai.message}
              </div>
            )}
          </div>

          {/* 4. Vercel Eve Agent */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>4. Vercel Eve Agent (Verda Kimi + Codex Provider)</strong>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className={`provider-pill ${config.eveConfigured ? "" : "demo"}`}>
                  {config.eveConfigured ? "CONFIGURED" : "OPTIONAL"}
                </span>
                <button type="button" className="btn sm" onClick={() => void handleTest("eve")}>
                  <Plug size={13} /> Test
                </button>
              </div>
            </div>

            <div className="grid-2">
              <div className="field">
                <label>Eve Server URL (see eve-agent/ folder)</label>
                <input
                  className="input"
                  placeholder="http://127.0.0.1:3030"
                  value={eveBaseUrl}
                  onChange={(e) => setEveBaseUrl(e.target.value)}
                />
              </div>
              <div className="field">
                <label>Eve API Key (optional)</label>
                <input
                  type="password"
                  className="input"
                  placeholder="Optional bearer token"
                  value={eveApiKey}
                  onChange={(e) => setEveApiKey(e.target.value)}
                />
              </div>
            </div>
            {testResults.eve && (
              <div style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
                {testResults.eve.ok ? <CheckCircle2 size={14} color="#3fb594" /> : <XCircle size={14} color="#e06b57" />}
                {testResults.eve.message}
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <span style={{ fontSize: 14, color: "var(--accent-teal)" }}>{savedNotice}</span>
          <button type="submit" className="btn primary" disabled={saving}>
            Save Provider Settings
          </button>
        </div>
        </form>
      </div>
    </div>
  );
}
