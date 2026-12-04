import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { addMilestones, listMilestones } from "@/lib/services/billing";

const Body = z.object({
  total: z.number().positive().optional(),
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

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const milestones = await listMilestones(actor, id);
    return { milestones };
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const milestones = await addMilestones(actor, id, body.milestones, body.total);
    return { milestones };
  }, 201);
}

