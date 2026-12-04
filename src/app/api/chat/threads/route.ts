import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { chatThreads } from "@/lib/db/schema";
import { handleApi, requireApiActor } from "@/lib/api-helpers";

export async function GET() {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const threads = await db
      .select()
      .from(chatThreads)
      .where(eq(chatThreads.userId, actor.id))
      .orderBy(desc(chatThreads.updatedAt))
      .limit(50);
    return { threads };
  });
}

