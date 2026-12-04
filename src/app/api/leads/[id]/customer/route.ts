import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { upsertCustomerForLead } from "@/lib/services/leads";

const Body = z.object({
  name: z.string().min(1),
  gstin: z.string().nullable().optional(),
  pan: z.string().nullable().optional(),
  billingAddress: z.string().nullable().optional(),
  city: z.string().nullable().optional(),
  state: z.string().nullable().optional(),
  stateCode: z.string().nullable().optional(),
  pincode: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const { id } = await params;
    const body = await parseJson(req, Body);
    const customer = await upsertCustomerForLead(actor, id, body);
    return { customer };
  });
}

