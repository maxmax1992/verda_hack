import type { Employee, TaskNote, ResolvedProviderId } from "../../shared/types";

export interface AgentContext {
  employee: Employee;
  managerName: string;
  colleagues: Array<{ id: string; name: string; role: string; department: string; isManager: boolean }>;
  task?: TaskNote;
  trigger:
    | { kind: "triage_task"; task: TaskNote }
    | { kind: "work_task"; task: TaskNote; stepIndex: number; priorContext: string }
    | { kind: "peer_question"; from: Employee; question: string; task?: TaskNote }
    | { kind: "manager_review_escalation"; origin: Employee; question: string; context: string; task: TaskNote }
    | { kind: "ceo_steer"; message: string; mode: "direct" | "proximity" | "shout" };
}

export interface AgentActionResult {
  providerUsed: ResolvedProviderId;
  thought: string;
  speech: string;
  action:
    | { type: "delegate"; assigneeId: string; note: string }
    | { type: "ask_colleague"; colleagueId: string; question: string }
    | { type: "escalate"; question: string; context: string; options: string[] }
    | { type: "resolve_escalation"; decision: string }
    | { type: "write_artifact"; filename: string; content: string; summary: string; completeTask: boolean }
    | { type: "acknowledge"; summary: string };
  eveSession?: { sessionId: string; continuationToken?: string };
}
