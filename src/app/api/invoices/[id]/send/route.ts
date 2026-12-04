import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { sendInvoice } from "@/lib/services/billing";

const Body = z.object({ to: z.string().email().optional() }).default({});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body).catch(() => ({ to: undefined }));
    return sendInvoice(actor, id, body.to);
  });
}

