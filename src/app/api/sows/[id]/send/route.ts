import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { sendSowForSignature } from "@/lib/services/billing";

const Body = z.object({ message: z.string().optional() }).default({});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body).catch(() => ({ message: undefined }));
    return sendSowForSignature(actor, id, body.message);
  });
}

