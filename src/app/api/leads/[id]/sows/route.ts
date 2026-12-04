import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { createSow } from "@/lib/services/billing";

export const maxDuration = 120;

const Body = z.object({
  title: z.string().optional(),
  scope: z.string().optional(),
  totalAmount: z.number().positive(),
  mode: z.enum(["template", "ai"]).default("ai"),
  templateDocId: z.string().uuid().optional(),
  signerEmail: z.string().email().optional(),
  milestones: z
    .array(
      z.object({
        name: z.string().min(1),
        percent: z.number().nonnegative().optional(),
        amount: z.number().nonnegative().optional(),
        dueDate: z.string().optional(),
      }),
    )
    .min(1),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const sow = await createSow(actor, id, body);
    return { sow };
  }, 201);
}

