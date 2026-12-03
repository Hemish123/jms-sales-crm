import { NextResponse } from "next/server";
import { z } from "zod";
import { getActor } from "@/lib/auth";
import { getOrCreateThread, runChatTurn } from "@/lib/ai/agent";

export const maxDuration = 120;

const Body = z.object({
  threadId: z.string().uuid().optional(),
  text: z.string().min(1).max(8000),
  source: z.enum(["chat", "voice"]).optional(),
});

export async function POST(req: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const parsed = Body.safeParse(await req.json());
  if (!parsed.success) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  try {
    const thread = await getOrCreateThread(actor, parsed.data.threadId);
    const out = await runChatTurn(actor, thread.id, parsed.data.text, parsed.data.source ?? "chat");
    return NextResponse.json({ threadId: thread.id, ...out });
  } catch (e) {
    console.error("chat error", e);
    return NextResponse.json({ error: "The assistant is unavailable right now. Please try again." }, { status: 500 });
  }
}
