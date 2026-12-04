import { handleApi, requireApiActor } from "@/lib/api-helpers";
import { deleteDocument } from "@/lib/services/documents";

export async function DELETE(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    await deleteDocument(actor, id);
    return { ok: true };
  });
}

