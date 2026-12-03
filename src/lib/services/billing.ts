import "server-only";
import crypto from "crypto";
import { and, asc, desc, eq, inArray, like, lt, ne, sql } from "drizzle-orm";
import { db } from "../db";
import {
  activities,
  customers,
  invoices,
  leads,
  milestones,
  payments,
  sows,
  users,
  type InvoiceItem,
} from "../db/schema";
import { CAN, assert, withScope, type Actor } from "../permissions";
import { computeGst, financialYear, formatINR, round2, amountInWords } from "../gst";
import { renderInvoicePdf } from "../pdf/invoice";
import { PdfWriter } from "../pdf/writer";
import { fillDocxTemplate, DOCX_MIME } from "../docx";
import { generateText } from "../ai/client";
import { getFile, newKey, putFile } from "../storage";
import { sendMail, textToHtml } from "../mail";
import { readDocumentFile } from "./documents";
import { advanceStage, getLeadOrThrow } from "./leads";
import { getCompany } from "./settings";

const appUrl = () => (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000").replace(/\/$/, "");
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d: string, n: number) => new Date(new Date(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);

// ---------------- SOW ----------------

export type MilestoneInput = { name: string; percent?: number; amount?: number; dueDate?: string };

function resolveMilestones(total: number, ms: MilestoneInput[]) {
  const rows = ms.map((m) => ({
    name: m.name,
    percent: m.percent ?? (m.amount != null ? round2((m.amount / total) * 100) : 0),
    amount: m.amount ?? round2((total * (m.percent ?? 0)) / 100),
    dueDate: m.dueDate || null,
  }));
  const sum = round2(rows.reduce((s, r) => s + r.amount, 0));
  if (Math.abs(sum - total) > 1) throw new Error(`Milestones add up to ${formatINR(sum)} but the SOW total is ${formatINR(total)}.`);
  return rows;
}

export async function createSow(
  actor: Actor,
  leadId: string,
  opts: {
    title?: string;
    scope?: string;
    totalAmount: number;
    milestones: MilestoneInput[];
    mode: "template" | "ai";
    templateDocId?: string;
    signerEmail?: string;
  },
) {
  assert(CAN.billing(actor), "SOWs are created by sales or admin.");
  const lead = await getLeadOrThrow(actor, leadId);
  const company = await getCompany();
  const ms = resolveMilestones(opts.totalAmount, opts.milestones);
  const clientName = lead.companyName ?? lead.contactName;
  const title = opts.title ?? `Statement of Work - ${clientName}`;
  const date = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });

  let scope = opts.scope ?? "";
  let fileKey: string;
  let fileName: string;
  if (opts.mode === "template") {
    if (!opts.templateDocId) throw new Error("Pick an SOW template from the document repository.");
    const { doc, data } = await readDocumentFile(opts.templateDocId);
    if (doc.category !== "template_sow") throw new Error("That document is not an SOW template.");
    const out = fillDocxTemplate(data, {
      title,
      date,
      client_name: clientName,
      contact_name: lead.contactName,
      scope,
      total_amount: formatINR(opts.totalAmount),
      amount_words: amountInWords(opts.totalAmount),
      milestones: ms.map((m, i) => ({ sr: i + 1, name: m.name, percent: m.percent, amount: formatINR(m.amount), due_date: m.dueDate ?? "" })),
      our_company: company.name,
    });
    fileName = `${title}.docx`.replace(/[\\/:*?"<>|]/g, "");
    fileKey = await putFile(newKey("sow", fileName), out, DOCX_MIME);
  } else {
    scope = await generateText({
      system:
        "You write clear Statements of Work for an Indian IT services company. Markdown with # / ## headings and - bullets, no tables. " +
        "Sections: Background, Scope of work, Out of scope, Deliverables, Acceptance criteria, Timeline & milestones, " +
        "Commercials & payment terms, Change requests, Assumptions, Governance. Use the exact milestones and amounts given.",
      prompt:
        `Client: ${clientName}\nRequirement: ${lead.requirement ?? "-"}\nScope notes from salesperson: ${opts.scope || "-"}\n` +
        `Total (excl. GST): ${formatINR(opts.totalAmount)}\nMilestones:\n` +
        ms.map((m) => `- ${m.name}: ${m.percent}% = ${formatINR(m.amount)}${m.dueDate ? ` due ${m.dueDate}` : ""}`).join("\n") +
        `\nOur company: ${company.name}`,
      effort: "high",
    });
    const pdf = await PdfWriter.create();
    pdf.text(title, { size: 16, bold: true });
    pdf.text(`${company.name} and ${clientName}  |  ${date}`, { size: 9, color: [0.4, 0.4, 0.45] });
    pdf.line();
    pdf.markdown(scope);
    fileName = `${title}.pdf`.replace(/[\\/:*?"<>|]/g, "");
    fileKey = await putFile(newKey("sow", fileName), await pdf.save(), "application/pdf");
  }

  return db.transaction(async (tx) => {
    const [sow] = await tx
      .insert(sows)
      .values({
        leadId,
        customerId: lead.customerId,
        title,
        scope: scope || "(see attached document)",
        totalAmount: opts.totalAmount,
        fileKey,
        fileName,
        signToken: crypto.randomBytes(24).toString("base64url"),
        signerEmail: opts.signerEmail ?? lead.email,
        createdById: actor.id,
      })
      .returning();
    // Replace any pending milestones for this lead with the SOW's schedule.
    await tx.delete(milestones).where(and(eq(milestones.leadId, leadId), eq(milestones.status, "pending")));
    await tx.insert(milestones).values(ms.map((m, i) => ({ ...m, leadId, sowId: sow.id, sortOrder: i })));
    return sow;
  });
}

export async function getSow(actor: Actor, id: string) {
  const [s] = await db.select().from(sows).where(eq(sows.id, id)).limit(1);
  if (!s) throw new Error("SOW not found");
  await getLeadOrThrow(actor, s.leadId);
  return s;
}

/** Emails the SOW with a secure link where the client types their name to sign. */
export async function sendSowForSignature(actor: Actor, id: string, message?: string) {
  const s = await getSow(actor, id);
  if (s.status === "signed") throw new Error("This SOW is already signed.");
  if (!s.signerEmail) throw new Error("Add the signer's email first.");
  const link = `${appUrl()}/sign/${s.signToken}`;
  const body =
    (message ? message + "\n\n" : `Hello,\n\nPlease find attached the ${s.title}.\n\n`) +
    `You can review and sign it online here:\n${link}\n\nThank you.`;
  const { via } = await sendMail({
    fromUserId: actor.id,
    to: s.signerEmail,
    subject: `Please sign: ${s.title}`,
    html: textToHtml(body).replace(link, `<a href="${link}">${link}</a>`),
    attachments: s.fileKey
      ? [{ filename: s.fileName ?? "SOW", content: await getFile(s.fileKey), contentType: s.fileName?.endsWith(".pdf") ? "application/pdf" : DOCX_MIME }]
      : [],
  });
  await db.update(sows).set({ status: "sent", sentAt: new Date() }).where(eq(sows.id, id));
  await db.insert(activities).values({
    leadId: s.leadId,
    userId: actor.id,
    type: "email",
    summary: `SOW "${s.title}" sent to ${s.signerEmail} for signature (via ${via})`,
  });
  return { link, via };
}

/** Public: called from /sign/[token]. Records typed-name e-signature with timestamp and IP. */
export async function signSowByToken(token: string, signedName: string, ip: string, decline = false) {
  const [s] = await db.select().from(sows).where(eq(sows.signToken, token)).limit(1);
  if (!s) throw new Error("This signing link is invalid.");
  if (s.status === "signed") throw new Error("This SOW has already been signed.");
  if (!decline && signedName.trim().length < 3) throw new Error("Please type your full name to sign.");
  await db
    .update(sows)
    .set(decline ? { status: "declined" } : { status: "signed", signedName: signedName.trim(), signedAt: new Date(), signedIp: ip })
    .where(eq(sows.id, s.id));
  await db.insert(activities).values({
    leadId: s.leadId,
    type: "system",
    summary: decline ? `Client declined SOW "${s.title}"` : `SOW "${s.title}" signed by ${signedName.trim()} (IP ${ip})`,
  });
  if (!decline) {
    const [lead] = await db.select().from(leads).where(eq(leads.id, s.leadId)).limit(1);
    if (lead && lead.stage !== "won") await db.update(leads).set({ stage: "won", updatedAt: new Date() }).where(eq(leads.id, lead.id));
  }
}

export async function renderSignatureCertificate(sowId: string) {
  const [s] = await db.select().from(sows).where(eq(sows.id, sowId)).limit(1);
  if (!s || s.status !== "signed") throw new Error("SOW not signed");
  const company = await getCompany();
  const pdf = await PdfWriter.create();
  pdf.text("Electronic Signature Certificate", { size: 16, bold: true });
  pdf.line();
  pdf.text(`Document: ${s.title}`);
  pdf.text(`File: ${s.fileName ?? "-"}`);
  pdf.text(`Issued by: ${company.name}`);
  pdf.text(`Signer email: ${s.signerEmail ?? "-"}`);
  pdf.text(`Signed by (typed name): ${s.signedName}`);
  pdf.text(`Signed at: ${s.signedAt?.toISOString()}`);
  pdf.text(`Signer IP address: ${s.signedIp}`);
  pdf.text(`Contract value: ${formatINR(s.totalAmount)}`);
  pdf.y -= 10;
  pdf.text(
    "The signer opened a unique link sent to the email above, reviewed the document and typed their name to accept it.",
    { size: 9 },
  );
  return pdf.save();
}

// ---------------- Milestones ----------------

export async function addMilestones(actor: Actor, leadId: string, ms: MilestoneInput[], total?: number) {
  assert(CAN.billing(actor), "Milestones are managed by sales or admin.");
  const lead = await getLeadOrThrow(actor, leadId);
  const base = total ?? lead.estimatedValue ?? ms.reduce((s, m) => s + (m.amount ?? 0), 0);
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(milestones).where(eq(milestones.leadId, leadId));
  return db
    .insert(milestones)
    .values(
      ms.map((m, i) => ({
        leadId,
        name: m.name,
        percent: m.percent ?? null,
        amount: m.amount ?? round2((base * (m.percent ?? 0)) / 100),
        dueDate: m.dueDate || null,
        sortOrder: n + i,
      })),
    )
    .returning();
}

// ---------------- Invoices ----------------

async function nextInvoiceNumber(prefix: string) {
  const fy = financialYear();
  const base = `${prefix}/${fy}/`;
  const [row] = await db
    .select({ max: sql<string | null>`max(${invoices.number})` })
    .from(invoices)
    .where(like(invoices.number, `${base}%`));
  const last = row?.max ? Number(row.max.slice(base.length)) : 0;
  return `${base}${String(last + 1).padStart(4, "0")}`;
}

export async function createInvoice(
  actor: Actor,
  leadId: string,
  opts: { milestoneId?: string; items?: InvoiceItem[]; dueDays?: number; gstRate?: number },
) {
  assert(CAN.billing(actor), "Invoices are raised by sales or admin.");
  const lead = await getLeadOrThrow(actor, leadId);
  if (!lead.customerId)
    throw new Error("Add the customer's billing and GST details first (customer master) before raising an invoice.");
  const [customer] = await db.select().from(customers).where(eq(customers.id, lead.customerId)).limit(1);
  const company = await getCompany();
  if (!company.gstin) throw new Error("Admin must add the company GSTIN in Settings before invoicing.");

  let items = opts.items ?? [];
  let milestone: typeof milestones.$inferSelect | undefined;
  if (opts.milestoneId) {
    [milestone] = await db.select().from(milestones).where(and(eq(milestones.id, opts.milestoneId), eq(milestones.leadId, leadId))).limit(1);
    if (!milestone) throw new Error("Milestone not found on this lead.");
    if (milestone.status !== "pending") throw new Error(`Milestone "${milestone.name}" is already ${milestone.status}.`);
    if (!items.length) items = [{ description: `${milestone.name}${lead.requirement ? ` - ${lead.requirement}` : ""}`, sac: company.defaultSac, qty: 1, rate: milestone.amount }];
  }
  if (!items.length) throw new Error("Add at least one line item or choose a milestone.");
  items = items.map((i) => ({ ...i, sac: i.sac || company.defaultSac, qty: i.qty || 1 }));

  const gstRate = opts.gstRate ?? company.defaultGstRate;
  const placeOfSupply = customer.stateCode ?? company.stateCode;
  const tax = computeGst(items, gstRate, company.stateCode, placeOfSupply);
  const issueDate = today();

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const number = await nextInvoiceNumber(company.invoicePrefix);
      const [inv] = await db
        .insert(invoices)
        .values({
          number,
          leadId,
          customerId: customer.id,
          milestoneId: milestone?.id,
          issueDate,
          dueDate: addDays(issueDate, opts.dueDays ?? company.paymentTermsDays),
          placeOfSupply,
          items,
          gstRate,
          ...tax,
          createdById: actor.id,
        })
        .returning();
      const pdf = await renderInvoicePdf(inv, customer, company);
      const key = await putFile(newKey("invoices", `${number.replace(/\//g, "-")}.pdf`), pdf, "application/pdf");
      await db.update(invoices).set({ fileKey: key }).where(eq(invoices.id, inv.id));
      if (milestone) await db.update(milestones).set({ status: "invoiced" }).where(eq(milestones.id, milestone.id));
      return { ...inv, fileKey: key };
    } catch (e) {
      if (String(e).includes("invoices_number_unique") && attempt < 2) continue; // concurrent numbering
      throw e;
    }
  }
  throw new Error("Could not allocate an invoice number");
}

export async function getInvoice(actor: Actor, id: string) {
  const [inv] = await db.select().from(invoices).where(eq(invoices.id, id)).limit(1);
  if (!inv) throw new Error("Invoice not found");
  await getLeadOrThrow(actor, inv.leadId);
  return inv;
}

export async function sendInvoice(actor: Actor, id: string, to?: string) {
  const inv = await getInvoice(actor, id);
  if (inv.status === "cancelled") throw new Error("Invoice is cancelled.");
  const [customer] = await db.select().from(customers).where(eq(customers.id, inv.customerId)).limit(1);
  const [lead] = await db.select().from(leads).where(eq(leads.id, inv.leadId)).limit(1);
  const recipient = to ?? customer.email ?? lead.email;
  if (!recipient) throw new Error("No email address for this customer.");
  const company = await getCompany();
  const { via } = await sendMail({
    fromUserId: actor.id,
    to: recipient,
    subject: `Invoice ${inv.number} from ${company.name}`,
    html: textToHtml(
      `Dear ${lead.contactName},\n\nPlease find attached invoice ${inv.number} dated ${inv.issueDate} for ${formatINR(inv.total)} (incl. GST), due on ${inv.dueDate}.\n\n` +
        (company.bankAccount ? `Bank: ${company.bankName}, A/c ${company.bankAccount}, IFSC ${company.bankIfsc}\n\n` : "") +
        `Thank you for your business.\n\n${company.name}`,
    ),
    attachments: inv.fileKey ? [{ filename: `${inv.number.replace(/\//g, "-")}.pdf`, content: await getFile(inv.fileKey), contentType: "application/pdf" }] : [],
  });
  if (inv.status === "draft") await db.update(invoices).set({ status: "sent", sentAt: new Date() }).where(eq(invoices.id, id));
  await db.insert(activities).values({
    leadId: inv.leadId,
    userId: actor.id,
    type: "email",
    summary: `Invoice ${inv.number} for ${formatINR(inv.total)} sent to ${recipient} (via ${via})`,
  });
  await advanceStage(actor, inv.leadId, "won");
  return { via };
}

export async function recordPayment(
  actor: Actor,
  invoiceId: string,
  p: { amount: number; receivedOn?: string; mode?: "bank_transfer" | "upi" | "cheque" | "card" | "other"; reference?: string },
) {
  assert(CAN.billing(actor), "Payments are recorded by sales or admin.");
  const inv = await getInvoice(actor, invoiceId);
  if (p.amount <= 0) throw new Error("Amount must be positive.");
  const balance = round2(inv.total - inv.amountPaid);
  if (p.amount > balance + 0.5) throw new Error(`Only ${formatINR(balance)} is outstanding on ${inv.number}.`);
  await db.insert(payments).values({
    invoiceId,
    amount: p.amount,
    receivedOn: p.receivedOn ?? today(),
    mode: p.mode ?? "bank_transfer",
    reference: p.reference,
    recordedById: actor.id,
  });
  const paid = round2(inv.amountPaid + p.amount);
  const status = paid >= inv.total - 0.5 ? "paid" : "partially_paid";
  await db.update(invoices).set({ amountPaid: paid, status }).where(eq(invoices.id, invoiceId));
  if (status === "paid" && inv.milestoneId) await db.update(milestones).set({ status: "paid" }).where(eq(milestones.id, inv.milestoneId));
  await db.insert(activities).values({
    leadId: inv.leadId,
    userId: actor.id,
    type: "system",
    summary: `Payment of ${formatINR(p.amount)} received against ${inv.number}${p.reference ? ` (ref ${p.reference})` : ""}. ${status === "paid" ? "Invoice fully paid." : `Balance ${formatINR(round2(inv.total - paid))}.`}`,
  });
  return { status, balance: round2(inv.total - paid) };
}

export async function listInvoices(actor: Actor, f: { outstandingOnly?: boolean } = {}) {
  const visible = db.select({ id: leads.id }).from(leads).where(withScope(actor));
  const conds = [inArray(invoices.leadId, visible)];
  if (f.outstandingOnly) conds.push(inArray(invoices.status, ["sent", "partially_paid"]));
  return db
    .select({
      id: invoices.id,
      number: invoices.number,
      issueDate: invoices.issueDate,
      dueDate: invoices.dueDate,
      total: invoices.total,
      amountPaid: invoices.amountPaid,
      status: invoices.status,
      leadId: invoices.leadId,
      customerName: customers.name,
    })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(...conds))
    .orderBy(desc(invoices.issueDate))
    .limit(300);
}

export async function listOverdueInvoices(actor: Actor) {
  const visible = db.select({ id: leads.id }).from(leads).where(withScope(actor));
  return db
    .select({ id: invoices.id, number: invoices.number, dueDate: invoices.dueDate, total: invoices.total, amountPaid: invoices.amountPaid, customerName: customers.name, leadId: invoices.leadId })
    .from(invoices)
    .innerJoin(customers, eq(customers.id, invoices.customerId))
    .where(and(inArray(invoices.leadId, visible), inArray(invoices.status, ["sent", "partially_paid"]), lt(invoices.dueDate, today())))
    .orderBy(asc(invoices.dueDate));
}

export async function listMilestones(actor: Actor, leadId: string) {
  await getLeadOrThrow(actor, leadId);
  return db.select().from(milestones).where(eq(milestones.leadId, leadId)).orderBy(asc(milestones.sortOrder));
}

export async function cancelInvoice(actor: Actor, id: string) {
  assert(actor.role === "admin", "Only an admin can cancel an invoice.");
  const inv = await getInvoice(actor, id);
  if (inv.amountPaid > 0) throw new Error("Cannot cancel an invoice with payments recorded.");
  await db.update(invoices).set({ status: "cancelled" }).where(eq(invoices.id, id));
  if (inv.milestoneId) await db.update(milestones).set({ status: "pending" }).where(eq(milestones.id, inv.milestoneId));
}

