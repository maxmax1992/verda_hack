import type {
  ActiveModel,
  Employee,
  ProviderConfigPublic,
  ProviderConfigUpdate,
  ProviderId,
  ShoutEvent,
  StickyColor,
  TaskNote,
  TaskPriority,
  TaskStatus,
  Vec2,
  WorldSnapshot,
} from "../../shared/types";

async function apiJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  getState: () => apiJson<WorldSnapshot>("/api/state"),

  createTask: (body: {
    title: string;
    description?: string;
    priority?: TaskPriority;
    color?: StickyColor;
    assigneeId?: string | null;
  }) =>
    apiJson<TaskNote>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateTask: (
    taskId: string,
    patch: Partial<{
      title: string;
      description: string;
      status: TaskStatus;
      priority: TaskPriority;
      color: StickyColor;
      assigneeId: string | null;
    }>
  ) =>
    apiJson<TaskNote>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  deleteTask: (taskId: string) =>
    apiJson<{ ok: boolean }>(`/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    }),

  hireEmployee: (body: {
    name: string;
    role: string;
    department?: Employee["department"];
    specialty?: string;
    managerId?: string;
    isManager?: boolean;
    provider?: ProviderId;
    model?: string;
    modelEntryId?: string;
    avatarColor?: string;
  }) =>
    apiJson<Employee>("/api/employees", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  updateEmployee: (
    employeeId: string,
    patch: Partial<{
      provider: ProviderId;
      model: string;
      modelEntryId: string;
      managerId: string;
      isManager: boolean;
      specialty: string;
      paused: boolean;
    }>
  ) =>
    apiJson<Employee>(`/api/employees/${encodeURIComponent(employeeId)}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  steerEmployee: (employeeId: string, message: string) =>
    apiJson<{ employee: Employee; reply: string }>(`/api/employees/${encodeURIComponent(employeeId)}/steer`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),

  resolveEscalation: (escalationId: string, resolution: string) =>
    apiJson(`/api/escalations/${encodeURIComponent(escalationId)}/resolve`, {
      method: "POST",
      body: JSON.stringify({ resolution }),
    }),

  ceoTalk: (body: {
    message: string;
    mode: "shout" | "proximity";
    ceoPos?: Vec2;
    targetEmployeeId?: string;
  }) =>
    apiJson<{
      shout: ShoutEvent;
      replies: Array<{ employeeId: string; name: string; reply: string }>;
    }>("/api/ceo/talk", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  readWorkspaceFile: (relPath: string) =>
    apiJson<{ path: string; content: string }>(`/api/workspace/${encodeURIComponent(relPath)}`),

  addModel: (body: Omit<ActiveModel, "id"> & { id?: string }) =>
    apiJson<ActiveModel>("/api/models", {
      method: "POST",
      body: JSON.stringify(body),
    }),

  removeModel: (modelId: string) =>
    apiJson<{ ok: boolean }>(`/api/models/${encodeURIComponent(modelId)}`, {
      method: "DELETE",
    }),

  updateProviders: (patch: ProviderConfigUpdate) =>
    apiJson<ProviderConfigPublic>("/api/providers", {
      method: "POST",
      body: JSON.stringify(patch),
    }),

  testProvider: (provider: "verda" | "codex" | "openai" | "eve", model?: string) =>
    apiJson<{ ok: boolean; latencyMs: number; message: string }>("/api/providers/test", {
      method: "POST",
      body: JSON.stringify({ provider, model }),
    }),
};
