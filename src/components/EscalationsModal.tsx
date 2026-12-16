import { useState } from "react";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import type { EscalationItem, TaskNote } from "../../shared/types";
import { api } from "../lib/api";

interface EscalationsModalProps {
  escalations: EscalationItem[];
  tasks: TaskNote[];
  onClose: () => void;
}

export function EscalationsModal({ escalations, tasks, onClose }: EscalationsModalProps) {
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const pending = escalations.filter((e) => e.status === "pending");
  const resolved = escalations.filter((e) => e.status === "resolved");
  const taskMap = new Map(tasks.map((t) => [t.id, t]));

  async function decide(escId: string, answer: string) {
    if (!answer.trim() || busyId) return;
    setBusyId(escId);
    try {
      await api.resolveEscalation(escId, answer.trim());
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window narrow" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              <AlertTriangle size={20} color="#fbbf24" />
              CEO Escalation Queue
            </h2>
            <p className="modal-sub">
              Unclear decisions rise through managers to you. Pick an option or type your call to unblock the team.
            </p>
          </div>
          <button className="btn sm" onClick={onClose}>
            <X size={16} /> Close
          </button>
        </div>

        <div className="modal-body">
          {pending.length === 0 ? (
            <div className="card" style={{ alignItems: "center", padding: 28, textAlign: "center" }}>
              <CheckCircle2 size={28} color="#3fb594" />
              <strong>All clear — no pending escalations!</strong>
              <span style={{ fontSize: 13, color: "var(--ink-muted)" }}>
                Pin a strategic or open-ended Post-it on the Kanban board to watch an escalation climb the chain.
              </span>
            </div>
          ) : (
            pending.map((esc) => {
              const task = taskMap.get(esc.taskId);
              return (
                <div key={esc.id} className="card" style={{ borderColor: "rgba(232, 168, 72, 0.5)" }}>
                  <div className="chain-crumb">ESCALATION CHAIN: {esc.chain.join(" → ")}</div>
                  <div>
                    <strong style={{ fontSize: 15 }}>{esc.question}</strong>
                    {task && (
                      <div style={{ fontSize: 12, color: "var(--ink-muted)", marginTop: 4 }}>
                        Post-it: "{task.title}" — {esc.context}
                      </div>
                    )}
                  </div>

                  <div className="option-list">
                    {esc.options.map((opt) => (
                      <button
                        key={opt}
                        className="option-btn"
                        disabled={busyId === esc.id}
                        onClick={() => void decide(esc.id, opt)}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input"
                      placeholder="Or type your own CEO directive..."
                      value={customAnswers[esc.id] ?? ""}
                      onChange={(e) =>
                        setCustomAnswers((prev) => ({ ...prev, [esc.id]: e.target.value }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          void decide(esc.id, customAnswers[esc.id] ?? "");
                        }
                      }}
                    />
                    <button
                      className="btn primary"
                      disabled={busyId === esc.id || !(customAnswers[esc.id] ?? "").trim()}
                      onClick={() => void decide(esc.id, customAnswers[esc.id] ?? "")}
                    >
                      Decide
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {resolved.length > 0 && (
            <div className="card">
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "var(--ink-muted)" }}>
                RECENT DECISIONS ({resolved.length})
              </strong>
              {resolved.slice(0, 5).map((esc) => (
                <div key={esc.id} style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                  <strong style={{ color: "var(--ink)" }}>{esc.chain.join(" → ")}:</strong>{" "}
                  {esc.resolution}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
