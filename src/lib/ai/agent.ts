import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { and, asc, eq } from "drizzle-orm";
import { db } from "../db";
import { chatMessages, chatThreads, type UiAction } from "../db/schema";
import type { Actor } from "../permissions";
import { anthropic, FALLBACK, MODEL } from "./client";
import { TOOL_DEFS, runTool } from "./tools";

const TZ = process.env.APP_TIMEZONE ?? "Asia/Kolkata";
const MAX_STEPS = 12;

// Stable instructions: kept byte-identical across requests so the prompt cache hits.
const SYSTEM = `You are the AI assistant inside JMS Tech's sales CRM. Salespeople, telesales executives and the admin run the whole CRM by chatting with you, often on a phone, sometimes by voice.

How to work:
- Act through the tools; the database is the source of truth. Never invent lead ids, document ids, amounts or GST details.
- Adding a lead: a contact name plus an email or phone is enough to create it. Call check_duplicate first; if a match exists, tell the user and ask before creating another. If the user gave only a name, ask for phone/email before creating. After creating, ask in one short line for the most useful missing details (company, requirement, how warm the lead is, next follow-up) — don't interrogate.
- When the user names a lead ("Rahul from Acme"), find it with search_leads. If several match, ask which one.
- Turn conversation summaries into log_activity entries and set stage/temperature when the user implies it ("very interested" → hot, "send proposal" → proposal stage happens on send).
- Relative dates ("tomorrow 11am", "next Monday") are in the user's timezone; convert to ISO with offset.
- Proposals, commercial proposals, SOWs and invoices: you create DRAFTS. The user reviews and taps Send on the card. Never say something was emailed or sent; say the draft is ready to review.
- Commercial proposal: if the repository has a commercial template, prefer mode=template unless the user asks for a detailed AI-written proposal. SOWs likewise.
- Before an SOW or invoice, the customer master needs billing name, GSTIN (or state) and address; ask for them if missing and save with save_customer_details.
- If a tool returns an error, explain it plainly and say what is needed.
- Telesales can add and qualify leads and hand them to a salesperson; commercials, SOWs, invoices and payments are for sales and admin. The tools enforce this.

Style: short, friendly, mobile-friendly replies. Use plain sentences and short lists. Amounts in INR with Indian digit grouping (e.g. Rs. 1,25,000). Do not show raw ids unless asked.`;

function contextBlock(actor: Actor) {
  const now = new Date().toLocaleString("en-IN", { timeZone: TZ, dateStyle: "full", timeStyle: "short" });
  return `Current user: ${actor.name ?? actor.email} (role: ${actor.role}). Now: ${now} (${TZ}).`;
}

export async function getOrCreateThread(actor: Actor, threadId?: string) {
  if (threadId) {
    const [t] = await db
      .select()
      .from(chatThreads)
      .where(and(eq(chatThreads.id, threadId), eq(chatThreads.userId, actor.id)))
      .limit(1);
    if (t) return t;
  }
  const [t] = await db.insert(chatThreads).values({ userId: actor.id }).returning();
  return t;
}

export async function loadThreadMessages(threadId: string) {
  return db.select().from(chatMessages).where(eq(chatMessages.threadId, threadId)).orderBy(asc(chatMessages.createdAt));
}

/**
 * One chat turn: appends the user's message, runs the tool loop until Claude answers,
 * and stores every API message unchanged so history replays exactly (append-only).
 */
export async function runChatTurn(actor: Actor, threadId: string, userText: string, source: "chat" | "voice" = "chat") {
  const rows = await loadThreadMessages(threadId);
  const messages = rows.map(
    (r) => ({ role: r.role, content: r.content }) as Anthropic.Beta.BetaMessageParam,
  );

  const ui: UiAction[] = [];
  const persist = async (m: Anthropic.Beta.BetaMessageParam, actions?: UiAction[]) => {
    messages.push(m);
    await db.insert(chatMessages).values({ threadId, role: m.role, content: m.content, uiActions: actions ?? null });
  };

  await persist({
    role: "user",
    content: [{ type: "text", text: source === "voice" ? `[spoken] ${userText}` : userText }],
  });

  if (rows.length === 0) {
    await db.update(chatThreads).set({ title: userText.slice(0, 60) }).where(eq(chatThreads.id, threadId));
  }

  let finalText = "";
  for (let step = 0; step < MAX_STEPS; step++) {
    const res = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: [
        { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
        { type: "text", text: contextBlock(actor) },
      ],
      tools: TOOL_DEFS,
      output_config: { effort: "medium" },
      messages,
      ...FALLBACK,
    });

    if (res.stop_reason === "refusal") {
      finalText = "Sorry, I can't help with that request. Try rephrasing, or use the forms instead.";
      break;
    }

    const toolUses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n").trim();

    if (res.stop_reason === "tool_use" && toolUses.length) {
      await persist({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
      const results = await Promise.all(
        toolUses.map(async (tu) => {
          const r = await runTool(tu.name, tu.input, { actor, ui, source });
          return { type: "tool_result" as const, tool_use_id: tu.id, content: r.content, is_error: r.isError };
        }),
      );
      await persist({ role: "user", content: results });
      continue;
    }

    if (res.stop_reason === "pause_turn") {
      await persist({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] });
      continue;
    }

    finalText = text || (res.stop_reason === "max_tokens" ? "That answer got too long. Please ask in smaller steps." : "Done.");
    await persist({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] }, ui);
    break;
  }

  if (!finalText) {
    finalText = "I took too many steps on that one. Please try again with a simpler request.";
    // Keep the transcript valid for the next turn: a tool_result message must be followed by an assistant turn.
    await persist({ role: "assistant", content: [{ type: "text", text: finalText }] }, ui);
  }
  await db.update(chatThreads).set({ updatedAt: new Date() }).where(eq(chatThreads.id, threadId));
  return { text: finalText, ui };
}

/** Flattens stored API messages into bubbles for the UI. */
export function toBubbles(rows: Awaited<ReturnType<typeof loadThreadMessages>>) {
  const out: { id: string; role: "user" | "assistant"; text: string; ui: UiAction[] }[] = [];
  for (const r of rows) {
    const blocks = r.content as { type: string; text?: string }[];
    const text = blocks
      .filter((b) => b.type === "text" && b.text)
      .map((b) => b.text!)
      .join("\n")
      .replace(/^\[spoken\] /, "");
    if (r.role === "user" && !text) continue; // tool results
    if (r.role === "assistant" && !text && !r.uiActions?.length) continue; // intermediate tool calls
    out.push({ id: r.id, role: r.role as "user" | "assistant", text, ui: r.uiActions ?? [] });
  }
  return out;
}
