import { and, desc, eq } from "drizzle-orm";
import { requireActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { chatThreads } from "@/lib/db/schema";
import { loadThreadMessages, toBubbles } from "@/lib/ai/agent";
import { ChatView } from "@/components/chat";

export default async function ChatPage({ searchParams }: { searchParams: Promise<{ t?: string; new?: string }> }) {
  const actor = await requireActor();
  const { t, new: fresh } = await searchParams;
  let thread = null;
  if (t) {
    [thread] = await db.select().from(chatThreads).where(and(eq(chatThreads.id, t), eq(chatThreads.userId, actor.id))).limit(1);
  } else if (!fresh) {
    // Resume today's conversation so context carries across visits.
    const [latest] = await db.select().from(chatThreads).where(eq(chatThreads.userId, actor.id)).orderBy(desc(chatThreads.updatedAt)).limit(1);
    if (latest && Date.now() - latest.updatedAt.getTime() < 12 * 3600_000) thread = latest;
  }
  const bubbles = thread ? toBubbles(await loadThreadMessages(thread.id)) : [];
  return <ChatView key={thread?.id ?? "new"} initialThreadId={thread?.id} initialBubbles={bubbles} userName={actor.name ?? actor.email} />;
}
