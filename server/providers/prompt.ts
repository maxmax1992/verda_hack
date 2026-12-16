import type { AgentActionResult, AgentContext } from "./types";
import type { ResolvedProviderId } from "../../shared/types";

export function buildAgentPrompt(ctx: AgentContext): { system: string; user: string } {
  const { employee, managerName, colleagues, trigger } = ctx;
  const roster = colleagues
    .map((c) => `- ${c.id}: ${c.name} (${c.role}, dept=${c.department}, manager=${c.isManager})`)
    .join("\n");

  const system = [
    `You are ${employee.name}, ${employee.role} (${employee.department}) at a fast-moving startup inside Founder House.`,
    `Specialty: ${employee.specialty}`,
    `Your manager is: ${managerName}.`,
    `Teammates:\n${roster || "(none)"}`,
    "",
    "Respond ONLY with a valid JSON object (no markdown fences) matching this schema:",
    "{",
    '  "thought": "short internal reasoning (1-2 sentences)",',
    '  "speech": "what you say aloud in a 3D speech bubble (max 140 chars, natural coworker tone)",',
    '  "action": { ...one of the allowed action objects below... }',
    "}",
    "",
    "Allowed action shapes:",
    '- {"type":"delegate","assigneeId":"<colleague id>","note":"brief handoff"}',
    '- {"type":"ask_colleague","colleagueId":"<colleague id>","question":"specific question"}',
    '- {"type":"escalate","question":"concise decision needed","context":"why this is unclear or strategic","options":["Option A","Option B","Option C"]}',
    '- {"type":"resolve_escalation","decision":"clear tactical decision from manager"}',
    '- {"type":"write_artifact","filename":"slug.md or slug.ts","content":"real markdown/code deliverable","summary":"1 sentence summary","completeTask":true}',
    '- {"type":"acknowledge","summary":"short confirmation or update"}',
  ].join("\n");

  let user = "";
  switch (trigger.kind) {
    case "triage_task":
      user = [
        `A new Post-it note appeared on the Kanban board:`,
        `Title: ${trigger.task.title}`,
        `Priority: ${trigger.task.priority}`,
        `Details: ${trigger.task.description || "(no extra description)"}`,
        "",
        "Decide whether to delegate to the best direct report using action.type='delegate', or take it yourself with 'acknowledge'.",
      ].join("\n");
      break;

    case "work_task":
      user = [
        `You are working on Post-it "${trigger.task.title}" (step ${trigger.stepIndex + 1}).`,
        `Description: ${trigger.task.description || "(brief post-it)"}`,
        `Prior context & decisions:\n${trigger.priorContext || "(none yet)"}`,
        "",
        "Rules:",
        "- If stepIndex === 0 and the description is vague, open-ended, or involves a product/pricing/architecture tradeoff AND no CEO decision exists in priorContext yet, either 'ask_colleague' for peer input or 'escalate' to your manager with 2-3 sharp options.",
        "- Otherwise produce a concrete deliverable using 'write_artifact' (with real code or structured spec in content, and completeTask: true when ready).",
      ].join("\n");
      break;

    case "peer_question":
      user = [
        `${trigger.from.name} (${trigger.from.role}) walked over to your desk and asked:`,
        `"${trigger.question}"`,
        trigger.task ? `Related task: ${trigger.task.title}` : "",
        "",
        "Reply helpfully and concisely using action.type='acknowledge' with your concrete answer in speech and summary.",
      ].join("\n");
      break;

    case "manager_review_escalation":
      user = [
        `${trigger.origin.name} (${trigger.origin.role}) escalated an unclear decision on task "${trigger.task.title}":`,
        `Question: ${trigger.question}`,
        `Context: ${trigger.context}`,
        "",
        "As their manager, decide:",
        "- If this is purely a local implementation/technical detail you own, use action.type='resolve_escalation' with your decision.",
        "- If this changes product direction, pricing, scope, brand, or needs CEO approval, use action.type='escalate' to pass it up the management chain with 2-3 clear options.",
      ].join("\n");
      break;

    case "ceo_steer":
      user = [
        `The CEO ${trigger.mode === "shout" ? "SHOUTED across the house" : trigger.mode === "proximity" ? "walked up beside you and said" : "messaged your workstation"}:`,
        `"${trigger.message}"`,
        ctx.task ? `Your current task: ${ctx.task.title} (${ctx.task.status})` : "You are currently between tasks.",
        "",
        "Respond directly to the CEO in speech, and if they asked for an artifact or update you can either 'write_artifact' or 'acknowledge' with what you're changing right now.",
      ].join("\n");
      break;
  }

  return { system, user };
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed = JSON.parse(candidate);
    if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
  } catch {
    // Try finding outermost braces
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(candidate.slice(start, end + 1));
        if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function parseAgentJson(
  raw: string,
  providerUsed: ResolvedProviderId,
  fallback: AgentActionResult
): AgentActionResult {
  const obj = extractJsonObject(raw);
  if (!obj) {
    const clean = raw.replace(/\s+/g, " ").trim().slice(0, 140);
    return {
      ...fallback,
      providerUsed,
      speech: clean || fallback.speech,
    };
  }

  const thought = typeof obj.thought === "string" && obj.thought.trim() ? obj.thought.trim() : fallback.thought;
  const speech =
    typeof obj.speech === "string" && obj.speech.trim()
      ? obj.speech.trim().slice(0, 160)
      : fallback.speech;

  const rawAction = obj.action as Record<string, unknown> | undefined;
  if (!rawAction || typeof rawAction.type !== "string") {
    return { ...fallback, providerUsed, thought, speech };
  }

  switch (rawAction.type) {
    case "delegate":
      if (typeof rawAction.assigneeId === "string") {
        return {
          providerUsed,
          thought,
          speech,
          action: {
            type: "delegate",
            assigneeId: rawAction.assigneeId,
            note: typeof rawAction.note === "string" ? rawAction.note : speech,
          },
        };
      }
      break;
    case "ask_colleague":
      if (typeof rawAction.colleagueId === "string" && typeof rawAction.question === "string") {
        return {
          providerUsed,
          thought,
          speech,
          action: {
            type: "ask_colleague",
            colleagueId: rawAction.colleagueId,
            question: rawAction.question,
          },
        };
      }
      break;
    case "escalate":
      if (typeof rawAction.question === "string") {
        const opts = Array.isArray(rawAction.options)
          ? rawAction.options.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 4)
          : [];
        return {
          providerUsed,
          thought,
          speech,
          action: {
            type: "escalate",
            question: rawAction.question,
            context: typeof rawAction.context === "string" ? rawAction.context : thought,
            options: opts.length >= 2 ? opts : ["Ship fast MVP first", "Build complete scalable version", "Pause and align scope"],
          },
        };
      }
      break;
    case "resolve_escalation":
      if (typeof rawAction.decision === "string") {
        return {
          providerUsed,
          thought,
          speech,
          action: { type: "resolve_escalation", decision: rawAction.decision },
        };
      }
      break;
    case "write_artifact":
      if (typeof rawAction.filename === "string" && typeof rawAction.content === "string") {
        return {
          providerUsed,
          thought,
          speech,
          action: {
            type: "write_artifact",
            filename: rawAction.filename.replace(/[^a-zA-Z0-9._/-]/g, "-"),
            content: rawAction.content,
            summary: typeof rawAction.summary === "string" ? rawAction.summary : speech,
            completeTask: Boolean(rawAction.completeTask),
          },
        };
      }
      break;
    case "acknowledge":
      return {
        providerUsed,
        thought,
        speech,
        action: {
          type: "acknowledge",
          summary: typeof rawAction.summary === "string" ? rawAction.summary : speech,
        },
      };
  }

  return { ...fallback, providerUsed, thought, speech };
}
