/**
 * Seeds the first admin (from ADMIN_EMAILS), company settings and the two sample templates.
 * Add SEED_DEMO=true to also create a demo salesperson, telesales exec and a few leads.
 * Usage: npm run db:seed
 */
import "dotenv/config";
import { readFileSync } from "fs";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import * as schema from "../src/lib/db/schema";
import { putFileForSeed } from "./storage-lite";

async function main() {
  const client = postgres(process.env.DATABASE_URL ?? "postgres://crm:crm@localhost:5432/crm", { max: 1 });
  const db = drizzle(client, { schema });
  const { users, leads, documents, activities, settings } = schema;

  const admins = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!admins.length) throw new Error("Set ADMIN_EMAILS in .env first");
  for (const email of admins) {
    await db.insert(users).values({ email, name: email.split("@")[0], role: "admin" }).onConflictDoNothing();
  }
  const [admin] = await db.select().from(users).where(eq(users.email, admins[0]));

  await db.insert(settings).values({
    key: "company",
    value: {
      name: "JMS Tech", gstin: "", address: "", state: "Maharashtra", stateCode: "27", email: "",
      website: "https://www.jmstech.co", invoicePrefix: "JMS", defaultGstRate: 18, defaultSac: "998314",
      paymentTermsDays: 15, invoiceTerms: "Payment due within 15 days. Please quote the invoice number when paying.",
    },
  }).onConflictDoNothing();

  const existing = await db.select().from(documents);
  const tpl = [
    { file: "templates/Commercial-Proposal-Template.docx", title: "Commercial proposal – standard format", category: "template_commercial" as const },
    { file: "templates/SOW-Template.docx", title: "SOW – standard format", category: "template_sow" as const },
  ];
  for (const t of tpl) {
    if (existing.some((d) => d.title === t.title)) continue;
    const data = readFileSync(t.file);
    const name = t.file.split("/").pop()!;
    const key = await putFileForSeed(`documents/seed/${name}`, data, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    await db.insert(documents).values({ title: t.title, category: t.category, fileKey: key, fileName: name, mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", size: data.length, uploadedById: admin.id, description: "Sample template — replace with your own letterhead version." });
  }

  if (process.env.SEED_DEMO === "true") {
    const [sales] = await db.insert(users).values({ email: "sales.demo@example.com", name: "Riya (Sales)", role: "sales" }).onConflictDoNothing().returning();
    const [tele] = await db.insert(users).values({ email: "tele.demo@example.com", name: "Aman (Telesales)", role: "telesales" }).onConflictDoNothing().returning();
    const owner = sales ?? admin;
    const demo = [
      { contactName: "Priya Shah", companyName: "Acme Retail Pvt Ltd", phone: "+91 98200 12345", email: "priya@acmeretail.example", requirement: "Shopify store + ERP integration", stage: "proposal_sent" as const, temperature: "hot" as const, estimatedValue: 450000 },
      { contactName: "Rahul Mehta", companyName: "Mehta Logistics", phone: "+91 99300 55555", email: "rahul@mehtalogistics.example", requirement: "Driver tracking mobile app", stage: "follow_up" as const, temperature: "warm" as const, estimatedValue: 800000 },
      { contactName: "Sneha Iyer", companyName: "Iyer Clinics", phone: "+91 98450 22222", email: "sneha@iyerclinics.example", requirement: "Appointment booking website", stage: "new" as const, temperature: "cold" as const, estimatedValue: 150000 },
    ];
    for (const d of demo) {
      const creator = d.stage === "new" && tele ? tele : owner;
      const [l] = await db.insert(leads).values({ ...d, source: "form", ownerId: creator.id, createdById: creator.id }).returning();
      await db.insert(activities).values({ leadId: l.id, userId: creator.id, type: "call", summary: `First call: interested in ${d.requirement}.` });
    }
  }
  await client.end();
  console.log("Seed complete. Admins:", admins.join(", "));
}
main().catch((e) => { console.error(e); process.exit(1); });
