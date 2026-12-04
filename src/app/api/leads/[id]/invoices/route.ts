import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { createInvoice } from "@/lib/services/billing";

const Body = z.object({
  milestoneId: z.string().uuid().optional(),
  items: z
    .array(
      z.object({
        description: z.string().min(1),
        sac: z.string().default(""),
        qty: z.number().positive().default(1),
        rate: z.number().nonnegative(),
      }),
    )
    .optional(),
  dueDays: z.number().int().positive().optional(),
  gstRate: z.number().nonnegative().optional(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const invoice = await createInvoice(actor, id, body);
    return { invoice };
  }, 201);
}

