import { useState, type FormEvent } from "react";
import { CheckCircle2, Cpu, Plug, Plus, Trash2, X, XCircle } from "lucide-react";
import type { ActiveModel, Employee, ProviderConfigPublic, ProviderId } from "../../shared/types";
import { api } from "../lib/api";

interface ModelTableModalProps {
  models: ActiveModel[];
  employees: Employee[];
  providers: ProviderConfigPublic;
  onClose: () => void;
  onOpenProviders: () => void;
}

const PRESETS: Array<Omit<ActiveModel, "id"> & { id: string }> = [
  {
    id: "model_kimi",
    label: "Kimi K3.1 Pro",
    provider: "verda",
    modelId: "kimi-k3-1-pro",
    accentColor: "#3fb594",
    notes: "Verda Inference · 1M context",
  },
  {
    id: "model_chatgpt",
    label: "ChatGPT",
    provider: "codex",
    modelId: "default",
    accentColor: "#55b2e8",
    notes: "Codex CLI (ChatGPT login)",
  },
  {
    id: "model_chatgpt_api",
    label: "ChatGPT API (GPT-4o)",
    provider: "openai",
    modelId: "gpt-4o",
    accentColor: "#7ea4d8",
    notes: "Direct OpenAI API key",
  },
  {
    id: "model_eve_codex",
    label: "Eve Agent (Codex / Kimi)",
    provider: "eve",
    modelId: "eve-session",
    accentColor: "#c49bff",
    notes: "Durable Vercel Eve session",
  },
  {
    id: "model_deepseek",
    label: "DeepSeek V4.1 Flash",
    provider: "verda",
    modelId: "deepseek-4-1-flash-1017",
    accentColor: "#e8a848",
    notes: "Fast coding on Verda",
  },
  {
    id: "model_glm",
    label: "GLM 5.4",
    provider: "verda",
    modelId: "glm-5-4",
    accentColor: "#e06b57",
    notes: "Low-cost coding on Verda",
  },
];

function isProviderReady(provider: ActiveModel["provider"], cfg: ProviderConfigPublic): boolean {
  if (provider === "verda") return cfg.verdaConfigured;
  if (provider === "codex") return cfg.codexAvailable;
  if (provider === "openai") return cfg.openaiConfigured;
  if (provider === "eve") return cfg.eveConfigured;
  return true;
}

export function ModelTableModal({
  models,
  employees,
  providers,
  onClose,
  onOpenProviders,
}: ModelTableModalProps) {
  const [label, setLabel] = useState("");
  const [provider, setProvider] = useState<Exclude<ProviderId, "auto">>("verda");
  const [modelId, setModelId] = useState("");
  const [accentColor, setAccentColor] = useState("#3fb594");
  const [adding, setAdding] = useState(false);
  const [tests, setTests] = useState<Record<string, { ok: boolean; message: string }>>({});

  async function handleAddCustom(e: FormEvent) {
    e.preventDefault();
    if (!label.trim() || adding) return;
    setAdding(true);
    try {
      await api.addModel({
        label: label.trim(),
        provider,
        modelId: modelId.trim() || "default",
        accentColor,
      });
      setLabel("");
      setModelId("");
    } finally {
      setAdding(false);
    }
  }

  async function handleTest(entry: ActiveModel) {
    if (entry.provider === "demo") {
      setTests((p) => ({ ...p, [entry.id]: { ok: true, message: "Local simulator ready" } }));
      return;
    }
    setTests((p) => ({ ...p, [entry.id]: { ok: true, message: "Running live ping..." } }));
    try {
      const res = await api.testProvider(entry.provider, entry.modelId);
      setTests((p) => ({ ...p, [entry.id]: { ok: res.ok, message: res.message } }));
    } catch (err) {
      setTests((p) => ({
        ...p,
        [entry.id]: { ok: false, message: err instanceof Error ? err.message : String(err) },
      }));
    }
  }

  const activeKeys = new Set(models.map((m) => `${m.provider}:${m.modelId}`));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              <Cpu size={20} color="#e8a848" />
              Model Strategy Table — Add & Remove Active Models
            </h2>
            <p className="modal-sub">
              Models placed on this table appear as 3D plaques in the office and populate every employee's model picker.
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn sm" onClick={onOpenProviders}>
              API Keys
            </button>
            <button className="btn sm" onClick={onClose}>
              <X size={16} /> Close
            </button>
          </div>
        </div>

        <div className="modal-body">
          {/* Active Models Currently On The Table */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
                ON THE TABLE ({models.length})
              </strong>
              <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                Remove a model to auto-reassign its employees
              </span>
            </div>

            {models.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--ink-muted)", padding: "10px 0" }}>
                No models on the table — click any preset below to add Kimi or ChatGPT back.
              </div>
            ) : (
              <div className="grid-2">
                {models.map((m) => {
                  const ready = isProviderReady(m.provider, providers);
                  const usedBy = employees.filter((e) => e.modelEntryId === m.id);
                  return (
                    <div
                      key={m.id}
                      className="card"
                      style={{
                        background: "rgba(10, 14, 20, 0.72)",
                        borderLeft: `4px solid ${m.accentColor}`,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 15 }}>{m.label}</div>
                          <div style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--ink-muted)" }}>
                            {m.provider.toUpperCase()} · {m.modelId}
                          </div>
                        </div>
                        <span className={`provider-pill ${ready ? "" : "demo"}`}>
                          {ready ? "LIVE" : "SETUP KEY"}
                        </span>
                      </div>

                      {m.notes && <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{m.notes}</div>}

                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                          Assigned to {usedBy.length} employee{usedBy.length === 1 ? "" : "s"}
                        </span>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button className="btn sm" onClick={() => void handleTest(m)}>
                            <Plug size={12} /> Test
                          </button>
                          <button
                            className="btn sm danger"
                            onClick={() => void api.removeModel(m.id)}
                            title="Remove model from table"
                          >
                            <Trash2 size={12} /> Remove
                          </button>
                        </div>
                      </div>

                      {tests[m.id] && (
                        <div style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                          {tests[m.id].ok ? (
                            <CheckCircle2 size={14} color="#3fb594" />
                          ) : (
                            <XCircle size={14} color="#e06b57" />
                          )}
                          <span>{tests[m.id].message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Add Presets & Custom Model */}
          <div className="grid-2">
            <div className="card">
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>QUICK ADD TO TABLE</strong>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {PRESETS.map((preset) => {
                  const alreadyOn = activeKeys.has(`${preset.provider}:${preset.modelId}`);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`btn sm ${alreadyOn ? "" : "teal"}`}
                      disabled={alreadyOn}
                      onClick={() => void api.addModel(preset)}
                    >
                      <Plus size={13} />
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <form className="card" onSubmit={handleAddCustom}>
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>ADD CUSTOM MODEL</strong>
              <div className="grid-2">
                <div className="field">
                  <label>Display Name</label>
                  <input
                    className="input"
                    placeholder="e.g. Kimi K3.1 Pro"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label>Provider</label>
                  <select
                    className="select"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as Exclude<ProviderId, "auto">)}
                  >
                    <option value="verda">Verda Inference</option>
                    <option value="codex">ChatGPT (Codex CLI)</option>
                    <option value="openai">OpenAI API</option>
                    <option value="eve">Vercel Eve</option>
                    <option value="demo">Local Demo</option>
                  </select>
                </div>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <div className="field" style={{ flex: 1 }}>
                  <label>Model ID</label>
                  <input
                    className="input"
                    placeholder="e.g. kimi-k3-1-pro or default"
                    value={modelId}
                    onChange={(e) => setModelId(e.target.value)}
                  />
                </div>
                <input
                  type="color"
                  value={accentColor}
                  onChange={(e) => setAccentColor(e.target.value)}
                  style={{ width: 40, height: 38, borderRadius: 8, border: "none", background: "transparent", cursor: "pointer" }}
                  title="3D plaque color"
                />
                <button type="submit" className="btn primary" disabled={adding || !label.trim()}>
                  <Plus size={14} /> Add
                </button>
              </div>
            </form>
          </div>

          {/* Assign Active Models to Employees */}
          <div className="card">
            <strong style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
              EMPLOYEE MODEL ASSIGNMENTS
            </strong>
            <div className="grid-2">
              {employees.map((emp) => (
                <div
                  key={emp.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "8px 10px",
                    borderRadius: 9,
                    background: "rgba(10, 14, 20, 0.55)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="dot" style={{ background: emp.avatarColor }} />
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{emp.name}</div>
                      <div style={{ fontSize: 11, color: "var(--ink-muted)" }}>{emp.role}</div>
                    </div>
                  </div>
                  <select
                    className="select"
                    style={{ width: 175 }}
                    value={emp.modelEntryId ?? ""}
                    onChange={(e) =>
                      void api.updateEmployee(emp.id, { modelEntryId: e.target.value })
                    }
                  >
                    <option value="">Auto</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
