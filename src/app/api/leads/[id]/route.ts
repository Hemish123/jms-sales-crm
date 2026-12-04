import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import * as leadsSvc from "@/lib/services/leads";

const PatchLeadBody = z.object({
  stage: z.enum(leadsSvc.STAGES).optional(),
  temperature: z.enum(leadsSvc.TEMPERATURES).optional(),
  source: z.enum(leadsSvc.SOURCES).optional(),
  lostReason: z.string().nullable().optional(),
  contactName: z.string().min(1).optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  companyName: z.string().nullable().optional(),
  designation: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  requirement: z.string().nullable().optional(),
  estimatedValue: z.number().nullable().optional(),
  nextFollowUpAt: z.string().datetime({ offset: true }).or(z.string().datetime()).nullable().optional(),
});

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    return leadsSvc.getLeadDetail(actor, id);
  });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, PatchLeadBody);
    const lead = await leadsSvc.updateLead(actor, id, {
      ...body,
      nextFollowUpAt: body.nextFollowUpAt === undefined ? undefined : body.nextFollowUpAt ? new Date(body.nextFollowUpAt) : null,
    });
    return { lead };
  });
}

