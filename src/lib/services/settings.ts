import "server-only";
import { eq } from "drizzle-orm";
import { db } from "../db";
import { settings, type CompanySettings } from "../db/schema";

export const DEFAULT_COMPANY: CompanySettings = {
  name: "JMS Tech",
  gstin: "",
  address: "",
  state: "Maharashtra",
  stateCode: "27",
  email: "",
  website: "https://www.jmstech.co",
  invoicePrefix: "JMS",
  defaultGstRate: 18,
  defaultSac: "998314",
  paymentTermsDays: 15,
  invoiceTerms: "Payment due within 15 days. Please quote the invoice number when paying.",
};

export async function getCompany(): Promise<CompanySettings> {
  const [row] = await db.select().from(settings).where(eq(settings.key, "company")).limit(1);
  return { ...DEFAULT_COMPANY, ...((row?.value as Partial<CompanySettings>) ?? {}) };
}

export async function saveCompany(value: CompanySettings) {
  await db
    .insert(settings)
    .values({ key: "company", value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}
