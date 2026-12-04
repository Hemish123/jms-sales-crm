import { z } from "zod";
import { handleApi, parseJson, requireApiActor } from "@/lib/api-helpers";
import { CAN, assert } from "@/lib/permissions";
import { getCompany, saveCompany } from "@/lib/services/settings";
import type { CompanySettings } from "@/lib/db/schema";

const Body = z.object({
  name: z.string().min(1).optional(),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  address: z.string().optional(),
  state: z.string().optional(),
  stateCode: z.string().optional(),
  email: z.string().optional(),
  phone: z.string().optional(),
  website: z.string().optional(),
  bankName: z.string().optional(),
  bankAccount: z.string().optional(),
  bankIfsc: z.string().optional(),
  bankBranch: z.string().optional(),
  invoicePrefix: z.string().optional(),
  defaultGstRate: z.number().nonnegative().optional(),
  defaultSac: z.string().optional(),
  paymentTermsDays: z.number().int().nonnegative().optional(),
  invoiceTerms: z.string().optional(),
  emailSignature: z.string().optional(),
});

export async function GET() {
  return handleApi(async () => {
    const actor = await requireApiActor();
    assert(CAN.manageSettings(actor), "Only the admin can view company settings.");
    const settings = await getCompany();
    return { settings };
  });
}

export async function PUT(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    assert(CAN.manageSettings(actor), "Only the admin can change settings.");
    const patch = await parseJson(req, Body);
    const current = await getCompany();
    const next: CompanySettings = { ...current, ...patch };
    if (next.gstin) next.gstin = next.gstin.toUpperCase();
    await saveCompany(next);
    return { settings: next };
  });
}

