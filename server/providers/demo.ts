import type { AgentActionResult, AgentContext } from "./types";

function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 36) || "deliverable"
  );
}

function pickAssigneeForTask(ctx: AgentContext, title: string, desc: string): string {
  const text = `${title} ${desc}`.toLowerCase();
  const reports = ctx.colleagues.filter((c) => !c.isManager);
  if (reports.length === 0) return ctx.employee.id;

  const findByKeywords = (keywords: string[]) =>
    reports.find((c) =>
      keywords.some((k) => `${c.role} ${c.department}`.toLowerCase().includes(k))
    );

  if (/(ui|frontend|design|page|css|layout|dashboard|landing|3d|button|modal|ux)/.test(text)) {
    return findByKeywords(["frontend", "design", "ui"])?.id ?? reports[0].id;
  }
  if (/(api|backend|auth|db|database|server|infra|redis|billing|webhook|scale|security)/.test(text)) {
    return findByKeywords(["backend", "systems", "infra"])?.id ?? reports[0].id;
  }
  if (/(pricing|launch|copy|growth|spec|pitch|marketing|customer|roadmap|gtm|deck)/.test(text)) {
    return findByKeywords(["product", "growth", "marketing"])?.id ?? reports[0].id;
  }
  return reports[Math.floor(Math.random() * reports.length)].id;
}

function needsStrategicDecision(title: string, desc: string): boolean {
  const text = `${title} ${desc}`.toLowerCase();
  if (/(pricing|budget|billing|auth|oauth|launch|pivot|monetiz|tier|brand|roadmap|enterprise|mvp|architecture|strategy|policy|hire)/.test(text)) {
    return true;
  }
  // Short, open-ended sticky notes naturally trigger clarifying questions!
  return desc.trim().length < 28;
}

function buildTailoredOptions(title: string, desc: string): { question: string; options: string[] } {
  const text = `${title} ${desc}`.toLowerCase();
  if (/(pricing|billing|monetiz|tier)/.test(text)) {
    return {
      question: `For "${title}", which pricing model should we lock in before shipping?`,
      options: [
        "Usage-based credits ($0.02/run + free starter pack)",
        "Flat Pro tier ($29/mo) + Enterprise seat billing",
        "Free open beta first, add Stripe paywall next sprint",
      ],
    };
  }
  if (/(auth|login|oauth|security)/.test(text)) {
    return {
      question: `For "${title}", which login path should ship in v1?`,
      options: [
        "GitHub + Google OAuth only (fastest onboarding)",
        "Email magic links + API keys for developers",
        "Full SSO/SAML ready for enterprise demos",
      ],
    };
  }
  if (/(landing|ui|design|dashboard|page|brand)/.test(text)) {
    return {
      question: `For "${title}", which visual direction should we commit to?`,
      options: [
        "Minimal editorial studio aesthetic with live interactive demo",
        "High-density developer console aesthetic with dark telemetry",
        "Warm founder-story landing page with video walkthrough",
      ],
    };
  }
  return {
    question: `"${title}" has open scope tradeoffs. Which direction should the team execute?`,
    options: [
      "Ship a focused 1-day MVP now and iterate from user feedback",
      "Invest in the full production architecture with tests & docs",
      "Prototype two variants and review together before committing",
    ],
  };
}

export function runDemoTurn(ctx: AgentContext): AgentActionResult {
  const { employee, trigger } = ctx;

  if (trigger.kind === "triage_task") {
    const targetId = pickAssigneeForTask(ctx, trigger.task.title, trigger.task.description);
    const target = ctx.colleagues.find((c) => c.id === targetId);
    if (target && target.id !== employee.id) {
      return {
        providerUsed: "demo",
        thought: `Triaging "${trigger.task.title}" — ${target.name} (${target.role}) is the best fit to own this.`,
        speech: `Hey ${target.name.split(" ")[0]}, can you take "${trigger.task.title}" from the board?`,
        action: {
          type: "delegate",
          assigneeId: target.id,
          note: `Assigned by ${employee.name} based on ${target.role} specialty.`,
        },
      };
    }
    return {
      providerUsed: "demo",
      thought: `I'll take ownership of "${trigger.task.title}" directly.`,
      speech: `Grabbing "${trigger.task.title}" off the board now.`,
      action: { type: "acknowledge", summary: `Claimed ${trigger.task.title}` },
    };
  }

  if (trigger.kind === "work_task") {
    const { task, stepIndex, priorContext } = trigger;
    const hasDecision = priorContext.includes("CEO DECISION:") || priorContext.includes("MANAGER DECISION:");
    const hasPeerSync = priorContext.includes("PEER INPUT:");

    // Step 0: Collaborate with a peer first if another non-manager exists and we haven't synced yet
    if (stepIndex === 0 && !hasPeerSync && !hasDecision) {
      const peer = ctx.colleagues.find((c) => c.id !== employee.id && c.id !== employee.managerId);
      if (peer && task.priority !== "low") {
        return {
          providerUsed: "demo",
          thought: `Before locking the spec for "${task.title}", I should sync quickly with ${peer.name}.`,
          speech: `Quick sync ${peer.name.split(" ")[0]} — any constraints for "${task.title}"?`,
          action: {
            type: "ask_colleague",
            colleagueId: peer.id,
            question: `Working on "${task.title}". Any interface or product constraints I should align with?`,
          },
        };
      }
    }

    // Step 0 or 1: Escalate unclear/strategic calls up the management chain
    if (stepIndex <= 1 && !hasDecision && needsStrategicDecision(task.title, task.description)) {
      const { question, options } = buildTailoredOptions(task.title, task.description);
      return {
        providerUsed: "demo",
        thought: `There is an open strategic tradeoff on "${task.title}". Escalating to ${ctx.managerName}.`,
        speech: `${ctx.managerName.split(" ")[0]}, I need a quick call on "${task.title}"!`,
        action: {
          type: "escalate",
          question,
          context: `Task "${task.title}" (${task.description || "brief post-it"}) needs direction before committing implementation.`,
          options,
        },
      };
    }

    // Produce real structured deliverable file in workspace/
    const ext = employee.department === "engineering" ? "md" : "md";
    const filename = `${employee.id}/${slugify(task.title)}.${ext}`;
    const timestamp = new Date().toISOString();
    const content = [
      `# ${task.title}`,
      "",
      `- **Owner:** ${employee.name} (${employee.role})`,
      `- **Priority:** ${task.priority}`,
      `- **Completed:** ${timestamp}`,
      "",
      "## Original Post-it",
      task.description || "_No extra notes provided on the sticky note._",
      "",
      "## Alignment & Decisions",
      priorContext ? priorContext.trim() : "- Executed directly with standard team defaults.",
      "",
      "## Deliverable Plan & Output",
      `1. **Architecture / Approach:** Scoped cleanly for ${employee.department} with modular boundaries and zero unnecessary dependencies.`,
      `2. **Core Implementation:** Built the primary workflow for "${task.title}" with clear interfaces and telemetry hooks.`,
      `3. **Verification:** Checked edge cases, happy path, and handoff readiness for the rest of the Founder House team.`,
      "",
      "## Next Recommended Follow-up",
      "- Review this deliverable in the Founder House Inspector or post a follow-up sticky note on the board.",
      "",
    ].join("\n");

    return {
      providerUsed: "demo",
      thought: `I have everything needed to finish "${task.title}" and write the deliverable to workspace/${filename}.`,
      speech: `Wrapped up "${task.title}" — moving the post-it to DONE!`,
      action: {
        type: "write_artifact",
        filename,
        content,
        summary: `Delivered ${filename} for "${task.title}".`,
        completeTask: true,
      },
    };
  }

  if (trigger.kind === "peer_question") {
    return {
      providerUsed: "demo",
      thought: `${trigger.from.name} asked about "${trigger.question}". Giving a concise ${employee.department} constraint.`,
      speech: `Keep the contract minimal JSON and zero breaking changes — I'm aligned!`,
      action: {
        type: "acknowledge",
        summary: `${employee.name} advised keeping the interface clean and lightweight with shared types.`,
      },
    };
  }

  if (trigger.kind === "manager_review_escalation") {
    const text = `${trigger.task.title} ${trigger.question}`.toLowerCase();
    const isPurelyTechnical =
      /(lint|format|refactor|naming|test runner|folder structure|css grid)/.test(text) &&
      employee.managerId === "ceo";

    if (isPurelyTechnical) {
      return {
        providerUsed: "demo",
        thought: `This is a tactical ${employee.department} detail — I can unblock ${trigger.origin.name} directly without bothering the CEO.`,
        speech: `Good catch ${trigger.origin.name.split(" ")[0]} — keep it simple and ship with unit tests.`,
        action: {
          type: "resolve_escalation",
          decision: `Approved by ${employee.name}: use the simplest maintainable approach and keep existing contracts stable.`,
        },
      };
    }

    const { question, options } = buildTailoredOptions(trigger.task.title, trigger.question);
    return {
      providerUsed: "demo",
      thought: `${trigger.origin.name}'s question affects product direction. Escalating up to ${ctx.managerName}.`,
      speech: `Good question — this needs ${ctx.managerName}'s sign-off. Walking over now!`,
      action: {
        type: "escalate",
        question: trigger.question || question,
        context: `Escalated via ${employee.name} from ${trigger.origin.name}: ${trigger.context}`,
        options,
      },
    };
  }

  // CEO steering / proximity / shout
  const msg = trigger.message.trim();
  const isShout = trigger.mode === "shout";
  return {
    providerUsed: "demo",
    thought: `Received direct CEO ${trigger.mode} instruction: "${msg}". Updating my priorities immediately.`,
    speech: isShout
      ? `Heard loud and clear boss! Adjusting on "${msg.slice(0, 48)}"!`
      : `Got it — pivoting right now on "${msg.slice(0, 60)}"!`,
    action: {
      type: "acknowledge",
      summary: `Acknowledged CEO directive: ${msg}`,
    },
  };
}
