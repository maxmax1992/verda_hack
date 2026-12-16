import { useEffect, useState, type FormEvent } from "react";
import { FileCode, Pause, Play, Send, Settings, Terminal, X } from "lucide-react";
import type { ActiveModel, Employee, ProviderId, TaskNote } from "../../shared/types";
import { api } from "../lib/api";

interface EmployeeWindowProps {
  employee: Employee;
  employees: Employee[];
  tasks: TaskNote[];
  models: ActiveModel[];
  onClose: () => void;
}

export function EmployeeWindow({ employee, employees, tasks, models, onClose }: EmployeeWindowProps) {
  const [tab, setTab] = useState<"stream" | "files" | "config">("stream");
  const [steerInput, setSteerInput] = useState("");
  const [sending, setSending] = useState(false);
  const [selectedFile, setSelectedFile] = useState<string | null>(employee.artifacts[0] ?? null);
  const [fileContent, setFileContent] = useState<string>("");
  const [modelEntryId, setModelEntryId] = useState(employee.modelEntryId ?? "");
  const [provider, setProvider] = useState<ProviderId>(employee.provider);
  const [model, setModel] = useState(employee.model ?? "");
  const [managerId, setManagerId] = useState(employee.managerId);
  const [savingConfig, setSavingConfig] = useState(false);

  const currentTask = employee.currentTaskId
    ? tasks.find((t) => t.id === employee.currentTaskId) ?? null
    : null;

  // Build org path from CEO down to this employee
  const orgPath: string[] = [];
  let cursor: Employee | undefined = employee;
  let guard = 0;
  while (cursor && guard < 6) {
    orgPath.unshift(cursor.name);
    if (cursor.managerId === "ceo") {
      orgPath.unshift("CEO");
      break;
    }
    cursor = employees.find((e) => e.id === cursor!.managerId);
    guard++;
  }

  useEffect(() => {
    if (tab === "files" && selectedFile) {
      api
        .readWorkspaceFile(selectedFile)
        .then((res) => setFileContent(res.content))
        .catch(() => setFileContent("(Unable to read file)"));
    }
  }, [tab, selectedFile]);

  useEffect(() => {
    if (!selectedFile && employee.artifacts.length > 0) {
      setSelectedFile(employee.artifacts[0]);
    }
  }, [employee.artifacts, selectedFile]);

  async function handleSteer(e: FormEvent) {
    e.preventDefault();
    if (!steerInput.trim() || sending) return;
    setSending(true);
    try {
      await api.steerEmployee(employee.id, steerInput.trim());
      setSteerInput("");
    } finally {
      setSending(false);
    }
  }

  async function handleSaveConfig(e: FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await api.updateEmployee(employee.id, {
        modelEntryId,
        ...(modelEntryId ? {} : { provider, model: model.trim() }),
        managerId,
      });
    } finally {
      setSavingConfig(false);
    }
  }

  const isPaused = employee.activity === "paused";

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              <span className="dot" style={{ background: employee.avatarColor }} />
              {employee.name} — {employee.role}
            </h2>
            <p className="modal-sub">
              Chain: {orgPath.join(" → ")} · Status: {employee.activity.replace(/_/g, " ")} · Provider:{" "}
              {employee.provider.toUpperCase()}
              {employee.eveSessionId ? ` · Eve session ${employee.eveSessionId.slice(0, 8)}` : ""}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              className="btn sm"
              onClick={() => void api.updateEmployee(employee.id, { paused: !isPaused })}
            >
              {isPaused ? <Play size={14} /> : <Pause size={14} />}
              {isPaused ? "Resume" : "Pause"}
            </button>
            <button className="btn sm" onClick={onClose}>
              <X size={16} /> Close
            </button>
          </div>
        </div>

        <div className="modal-body">
          {currentTask && (
            <div className="card" style={{ padding: "10px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong>Active Post-it: {currentTask.title}</strong>
                <span className="provider-pill">{currentTask.status.replace("_", " ")}</span>
              </div>
              {currentTask.description && (
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>{currentTask.description}</div>
              )}
            </div>
          )}

          <div className="tabs">
            <button
              className={`tab-btn ${tab === "stream" ? "active" : ""}`}
              onClick={() => setTab("stream")}
            >
              <Terminal size={14} style={{ display: "inline", marginRight: 6 }} />
              Live Window & Steer ({employee.logs.length})
            </button>
            <button
              className={`tab-btn ${tab === "files" ? "active" : ""}`}
              onClick={() => setTab("files")}
            >
              <FileCode size={14} style={{ display: "inline", marginRight: 6 }} />
              Workstation Files ({employee.artifacts.length})
            </button>
            <button
              className={`tab-btn ${tab === "config" ? "active" : ""}`}
              onClick={() => setTab("config")}
            >
              <Settings size={14} style={{ display: "inline", marginRight: 6 }} />
              Agent Harness Config
            </button>
          </div>

          {tab === "stream" && (
            <>
              <div className="log-terminal">
                {employee.logs.length === 0 && (
                  <div style={{ color: "var(--ink-muted)" }}>Waiting for instructions...</div>
                )}
                {employee.logs.map((entry) => (
                  <div key={entry.id} className="log-row">
                    <span className={`log-tag ${entry.kind}`}>{entry.kind}</span>
                    <span>
                      {entry.text}
                      {entry.meta ? (
                        <span style={{ color: "var(--ink-muted)", marginLeft: 8 }}>[{entry.meta}]</span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleSteer} style={{ display: "flex", gap: 8 }}>
                <input
                  className="input"
                  placeholder={`Steer ${employee.name} directly (e.g. "Ship dark mode MVP first" or "Sync with Devon")...`}
                  value={steerInput}
                  onChange={(e) => setSteerInput(e.target.value)}
                />
                <button className="btn primary" type="submit" disabled={sending || !steerInput.trim()}>
                  <Send size={15} /> Steer
                </button>
              </form>
            </>
          )}

          {tab === "files" && (
            <div className="grid-2" style={{ gridTemplateColumns: "240px 1fr" }}>
              <div className="card">
                <strong style={{ fontSize: 12, fontFamily: "var(--font-mono)" }}>workspace/</strong>
                {employee.artifacts.length === 0 ? (
                  <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    No artifacts written yet. Assign a Post-it note to generate real files here.
                  </div>
                ) : (
                  employee.artifacts.map((file) => (
                    <button
                      key={file}
                      className={`option-btn ${selectedFile === file ? "active" : ""}`}
                      style={selectedFile === file ? { borderColor: "var(--accent-amber)" } : undefined}
                      onClick={() => setSelectedFile(file)}
                    >
                      {file}
                    </button>
                  ))
                )}
              </div>
              <div className="code-viewer">
                {selectedFile ? fileContent || "Loading..." : "Select a file to inspect output."}
              </div>
            </div>
          )}

          {tab === "config" && (
            <form className="card" onSubmit={handleSaveConfig}>
              <div className="grid-2">
                <div className="field">
                  <label>Active Model (from Model Table)</label>
                  <select
                    className="select"
                    value={modelEntryId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setModelEntryId(id);
                      const chosen = models.find((m) => m.id === id);
                      if (chosen) {
                        setProvider(chosen.provider);
                        setModel(chosen.modelId);
                      }
                    }}
                  >
                    <option value="">Custom provider / override below</option>
                    {models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label} ({m.provider} · {m.modelId})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label>Agent Provider</label>
                  <select
                    className="select"
                    value={provider}
                    disabled={Boolean(modelEntryId)}
                    onChange={(e) => setProvider(e.target.value as ProviderId)}
                  >
                    <option value="auto">Auto (use global default)</option>
                    <option value="verda">Verda Inference (Kimi)</option>
                    <option value="codex">ChatGPT (Codex CLI)</option>
                    <option value="openai">OpenAI API</option>
                    <option value="eve">Vercel Eve Agent</option>
                    <option value="demo">Built-in Local Demo</option>
                  </select>
                </div>

                <div className="field">
                  <label>Model Override</label>
                  <input
                    className="input"
                    disabled={Boolean(modelEntryId)}
                    placeholder="e.g. kimi-k3-1-pro or default"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                  />
                </div>

                <div className="field">
                  <label>Reports To (Management Chain)</label>
                  <select
                    className="select"
                    value={managerId}
                    onChange={(e) => setManagerId(e.target.value)}
                  >
                    <option value="ceo">CEO (You)</option>
                    {employees
                      .filter((other) => other.id !== employee.id)
                      .map((other) => (
                        <option key={other.id} value={other.id}>
                          {other.name} ({other.role})
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="submit" className="btn teal" disabled={savingConfig}>
                  Save Agent Settings
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
