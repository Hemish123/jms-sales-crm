import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { chatThreads } from "@/lib/db/schema";
import { loadThreadMessages, toBubbles } from "@/lib/ai/agent";
import { handleApi, requireApiActor } from "@/lib/api-helpers";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const [thread] = await db
      .select()
      .from(chatThreads)
      .where(and(eq(chatThreads.id, id), eq(chatThreads.userId, actor.id)))
      .limit(1);
    if (!thread) throw new Error("Thread not found");
    const rows = await loadThreadMessages(thread.id);
    return { threadId: thread.id, messages: toBubbles(rows) };
  });
}

