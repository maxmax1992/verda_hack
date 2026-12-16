import { useState, type FormEvent } from "react";
import { Plus, Trash2, X, FileText } from "lucide-react";
import type { Employee, StickyColor, TaskNote, TaskPriority, TaskStatus } from "../../shared/types";
import { STICKY_HEX } from "../game/textures";
import { api } from "../lib/api";

interface KanbanModalProps {
  tasks: TaskNote[];
  employees: Employee[];
  onClose: () => void;
  onInspectEmployee: (employeeId: string) => void;
  onOpenEscalations: () => void;
}

const COLUMNS: Array<{ status: TaskStatus; label: string }> = [
  { status: "todo", label: "TODO" },
  { status: "in_progress", label: "IN PROGRESS" },
  { status: "blocked", label: "BLOCKED / ESCALATED" },
  { status: "done", label: "DONE" },
];

const COLORS: StickyColor[] = ["yellow", "pink", "cyan", "lime", "amber"];

export function KanbanModal({
  tasks,
  employees,
  onClose,
  onInspectEmployee,
  onOpenEscalations,
}: KanbanModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [color, setColor] = useState<StickyColor>("yellow");
  const [priority, setPriority] = useState<TaskPriority>("high");
  const [assigneeId, setAssigneeId] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const empMap = new Map(employees.map((e) => [e.id, e]));

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || submitting) return;
    setSubmitting(true);
    try {
      await api.createTask({
        title: title.trim(),
        description: description.trim(),
        color,
        priority,
        assigneeId: assigneeId || null,
      });
      setTitle("");
      setDescription("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Kanban Whiteboard — Post-it Notes</h2>
            <p className="modal-sub">
              Pin a note here and watch your team physically walk to the board, pick it up, and execute.
            </p>
          </div>
          <button className="btn sm" onClick={onClose} aria-label="Close board">
            <X size={16} /> Close
          </button>
        </div>

        <div className="modal-body">
          <form className="kanban-composer" onSubmit={handleCreate}>
            <div className="field">
              <label htmlFor="postit-title">Post-it Title</label>
              <input
                id="postit-title"
                className="input"
                placeholder="e.g. Launch OAuth login & API billing flow"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="field">
              <label htmlFor="postit-desc">Notes / Spec (leave brief to trigger clarifying escalations)</label>
              <input
                id="postit-desc"
                className="input"
                placeholder="Optional constraints, acceptance criteria, or open questions..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="field" style={{ justifyContent: "flex-end" }}>
              <button type="submit" className="btn primary" disabled={submitting || !title.trim()}>
                <Plus size={16} /> Pin Post-it
              </button>
            </div>

            <div className="kanban-composer-row">
              <div className="color-swatches" aria-label="Sticky note color">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`swatch ${color === c ? "active" : ""}`}
                    style={{ background: STICKY_HEX[c].bg }}
                    onClick={() => setColor(c)}
                    title={`Sticky color: ${c}`}
                  />
                ))}
              </div>

              <select
                className="select"
                style={{ width: 150 }}
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
              >
                <option value="low">Priority: Low</option>
                <option value="medium">Priority: Medium</option>
                <option value="high">Priority: High</option>
                <option value="urgent">Priority: Urgent</option>
              </select>

              <select
                className="select"
                style={{ width: "auto", minWidth: 275 }}
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
              >
                <option value="">Auto-route via Management Chain</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    Assign to: {emp.name} ({emp.role})
                  </option>
                ))}
              </select>
            </div>
          </form>

          <div className="kanban-cols">
            {COLUMNS.map((col) => {
              const items = tasks.filter((t) => t.status === col.status);
              return (
                <div key={col.status} className="kanban-col">
                  <div className="kanban-col-head">
                    <span>{col.label}</span>
                    <span className="badge-count">{items.length}</span>
                  </div>

                  {items.length === 0 && (
                    <div style={{ fontSize: 14, color: "var(--ink-muted)", padding: "8px 4px" }}>
                      No sticky notes here yet.
                    </div>
                  )}

                  {items.map((task) => {
                    const palette = STICKY_HEX[task.color] ?? STICKY_HEX.yellow;
                    const owner = task.assigneeId ? empMap.get(task.assigneeId) : null;
                    return (
                      <div
                        key={task.id}
                        className="sticky-card"
                        style={{ background: palette.bg, color: palette.ink }}
                      >
                        <h4>{task.title}</h4>
                        {task.description && <p>{task.description}</p>}
                        {task.blockedReason && (
                          <p style={{ fontWeight: 600 }}>Blocked: {task.blockedReason}</p>
                        )}
                        {task.outputSummary && (
                          <p style={{ fontWeight: 600 }}>Result: {task.outputSummary}</p>
                        )}

                        <div className="sticky-meta">
                          <span>{owner ? owner.name : "Auto-triage"}</span>
                          <span>{task.priority.toUpperCase()}</span>
                        </div>

                        <div className="sticky-actions">
                          {owner && (
                            <button
                              className="sticky-mini-btn"
                              onClick={() => onInspectEmployee(owner.id)}
                            >
                              Open Window
                            </button>
                          )}
                          {task.escalationId && (
                            <button className="sticky-mini-btn" onClick={onOpenEscalations}>
                              Decide Escalation
                            </button>
                          )}
                          {task.status !== "done" && (
                            <button
                              className="sticky-mini-btn"
                              onClick={() => void api.updateTask(task.id, { status: "done" })}
                            >
                              Mark Done
                            </button>
                          )}
                          {task.artifactFiles.length > 0 && owner && (
                            <button
                              className="sticky-mini-btn"
                              onClick={() => onInspectEmployee(owner.id)}
                              title={task.artifactFiles.join(", ")}
                            >
                              <FileText size={10} style={{ display: "inline", marginRight: 3 }} />
                              {task.artifactFiles.length} file
                            </button>
                          )}
                          <button
                            className="sticky-mini-btn"
                            onClick={() => void api.deleteTask(task.id)}
                            title="Remove post-it"
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
