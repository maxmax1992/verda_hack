import { defineTool } from "eve";
import { z } from "zod";

const HOUSE_API = process.env.FOUNDER_HOUSE_API ?? "http://127.0.0.1:3001";

export const readBoard = defineTool({
  description: "Read the current Kanban board post-it notes and team roster from Founder House.",
  inputSchema: z.object({}),
  execute: async () => {
    const res = await fetch(`${HOUSE_API}/api/state`);
    if (!res.ok) {
      throw new Error(`Founder House API error: ${res.status}`);
    }
    return await res.json();
  },
});

export const postTaskUpdate = defineTool({
  description: "Move a post-it note on the Founder House Kanban board or append a summary.",
  inputSchema: z.object({
    taskId: z.string(),
    status: z.enum(["todo", "in_progress", "blocked", "done"]),
    outputSummary: z.string().optional(),
  }),
  execute: async ({ taskId, status, outputSummary }) => {
    const res = await fetch(`${HOUSE_API}/api/tasks/${encodeURIComponent(taskId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, outputSummary }),
    });
    return await res.json();
  },
});
