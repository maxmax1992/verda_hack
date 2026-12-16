import { useState, type FormEvent } from "react";
import { UserPlus, X } from "lucide-react";
import type { ActiveModel, Employee } from "../../shared/types";
import { api } from "../lib/api";

interface TeamModalProps {
  employees: Employee[];
  models: ActiveModel[];
  onClose: () => void;
  onInspectEmployee: (employeeId: string) => void;
}

export function TeamModal({ employees, models, onClose, onInspectEmployee }: TeamModalProps) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [department, setDepartment] = useState<Employee["department"]>("engineering");
  const [specialty, setSpecialty] = useState("");
  const [managerId, setManagerId] = useState("maya");
  const [isManager, setIsManager] = useState(false);
  const [modelEntryId, setModelEntryId] = useState<string>(models[0]?.id ?? "");
  const [hiring, setHiring] = useState(false);

  async function handleHire(e: FormEvent) {
    e.preventDefault();
    if (!name.trim() || !role.trim() || hiring) return;
    setHiring(true);
    try {
      const picked = models.find((m) => m.id === modelEntryId);
      await api.hireEmployee({
        name: name.trim(),
        role: role.trim(),
        department,
        specialty: specialty.trim(),
        managerId,
        isManager,
        modelEntryId: picked?.id,
        provider: picked?.provider ?? "auto",
        model: picked?.modelId,
      });
      setName("");
      setRole("");
      setSpecialty("");
    } finally {
      setHiring(false);
    }
  }

  function renderTree(parentId: string, depth: number) {
    const children = employees.filter((e) => e.managerId === parentId);
    return children.map((emp) => (
      <div key={emp.id} style={{ marginLeft: depth * 18, display: "flex", flexDirection: "column", gap: 6 }}>
        <div className="org-node" onClick={() => onInspectEmployee(emp.id)}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span className="dot" style={{ background: emp.avatarColor }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                {emp.name}{" "}
                {emp.isManager && (
                  <span className="kbd" style={{ marginLeft: 4 }}>
                    MANAGER
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                {emp.role} · {emp.activity.replace(/_/g, " ")}
              </div>
            </div>
          </div>
          <span className="provider-pill">
            {models.find((m) => m.id === emp.modelEntryId)?.label ?? emp.provider}
          </span>
        </div>
        {renderTree(emp.id, depth + 1)}
      </div>
    ));
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-window" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">Team Org Chart & Hiring</h2>
            <p className="modal-sub">
              Click any employee to open their workstation window. Unclear decisions climb this management chain to you.
            </p>
          </div>
          <button className="btn sm" onClick={onClose}>
            <X size={16} /> Close
          </button>
        </div>

        <div className="modal-body">
          <div className="grid-2">
            <div className="card">
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>MANAGEMENT CHAIN</strong>
              <div className="org-node" style={{ borderColor: "var(--accent-amber)", cursor: "default" }}>
                <div>
                  <div style={{ fontWeight: 700 }}>You — CEO</div>
                  <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                    Final escalation authority · Board owner
                  </div>
                </div>
                <span className="kbd">TOP</span>
              </div>
              {renderTree("ceo", 1)}
            </div>

            <form className="card" onSubmit={handleHire}>
              <strong style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>HIRE NEW AI EMPLOYEE</strong>

              <div className="field">
                <label>Name</label>
                <input
                  className="input"
                  placeholder="e.g. Jordan Kim"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Role</label>
                <input
                  className="input"
                  placeholder="e.g. Staff AI Engineer / Brand Designer"
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                />
              </div>

              <div className="grid-2">
                <div className="field">
                  <label>Department</label>
                  <select
                    className="select"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as Employee["department"])}
                  >
                    <option value="engineering">Engineering</option>
                    <option value="product">Product</option>
                    <option value="design">Design</option>
                    <option value="growth">Growth</option>
                    <option value="operations">Operations</option>
                  </select>
                </div>

                <div className="field">
                  <label>Reports To</label>
                  <select
                    className="select"
                    value={managerId}
                    onChange={(e) => setManagerId(e.target.value)}
                  >
                    <option value="ceo">CEO (You)</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} ({e.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field">
                <label>Specialty / Standing Instructions</label>
                <input
                  className="input"
                  placeholder="e.g. Fast Rust APIs, crisp UX copy, growth experiments..."
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Active Model (from Model Table)</label>
                <select
                  className="select"
                  value={modelEntryId}
                  onChange={(e) => setModelEntryId(e.target.value)}
                >
                  {models.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label} ({m.provider} · {m.modelId})
                    </option>
                  ))}
                  {models.length === 0 && <option value="">Auto</option>}
                </select>
              </div>

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={isManager}
                  onChange={(e) => setIsManager(e.target.checked)}
                />
                Manager role (can triage board notes & review escalations)
              </label>

              <button type="submit" className="btn primary" disabled={hiring || !name.trim() || !role.trim()}>
                <UserPlus size={15} /> Hire & Spawn at Front Door
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
