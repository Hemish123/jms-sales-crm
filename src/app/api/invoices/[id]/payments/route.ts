import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { recordPayment } from "@/lib/services/billing";

const Body = z.object({
  amount: z.number().positive(),
  receivedOn: z.string().optional(),
  mode: z.enum(["bank_transfer", "upi", "cheque", "card", "other"]).optional(),
  reference: z.string().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    return recordPayment(actor, id, body);
  });
}

