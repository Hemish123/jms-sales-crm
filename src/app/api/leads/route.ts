import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import * as leadsSvc from "@/lib/services/leads";

const CreateLeadBody = z.object({
  contactName: z.string().min(1),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  companyName: z.string().nullable().optional(),
  designation: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  source: z.enum(leadsSvc.SOURCES).optional(),
  requirement: z.string().nullable().optional(),
  estimatedValue: z.number().nullable().optional(),
  temperature: z.enum(leadsSvc.TEMPERATURES).optional(),
  firstConversation: z.string().nullable().optional(),
  nextFollowUpAt: z.string().datetime({ offset: true }).or(z.string().datetime()).nullable().optional(),
  cardImageKey: z.string().nullable().optional(),
});

export async function GET(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const url = new URL(req.url);
    const stage = url.searchParams.get("stage") as leadsSvc.Stage | null;
    const limitParam = url.searchParams.get("limit");
    const leads = await leadsSvc.listLeads(actor, {
      q: url.searchParams.get("q") ?? undefined,
      stage: stage && leadsSvc.STAGES.includes(stage) ? stage : undefined,
      temperature: url.searchParams.get("temperature") ?? undefined,
      ownerId: url.searchParams.get("ownerId") ?? undefined,
      limit: limitParam ? Number(limitParam) : undefined,
    });
    return { leads };
  });
}

export async function POST(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const body = await parseJson(req, CreateLeadBody);
    const lead = await leadsSvc.createLead(actor, {
      ...body,
      nextFollowUpAt: body.nextFollowUpAt ? new Date(body.nextFollowUpAt) : null,
    });
    return { lead };
  }, 201);
}

