import "server-only";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { activities, leads, proposals, users, type Lead } from "../db/schema";
import { CAN, assert, type Actor } from "../permissions";
import { extract, generateText } from "../ai/client";
import { fillDocxTemplate, DOCX_MIME } from "../docx";
import { amountInWords, formatINR, round2 } from "../gst";
import { PdfWriter } from "../pdf/writer";
import { getFile, newKey, putFile } from "../storage";
import { sendMail, textToHtml, type MailAttachment } from "../mail";
import { getDocumentsByIds, readDocumentFile } from "./documents";
import { advanceStage, getLeadOrThrow } from "./leads";
import { getCompany } from "./settings";

const EmailDraft = z.object({
  subject: z.string().describe("Email subject line, under 80 characters"),
  body: z.string().describe("Plain-text email body with blank lines between paragraphs, including greeting and sign-off"),
});

async function leadContext(lead: Lead) {
  const acts = await db
    .select({ type: activities.type, summary: activities.summary, at: activities.occurredAt })
    .from(activities)
    .where(eq(activities.leadId, lead.id))
    .orderBy(desc(activities.occurredAt))
    .limit(15);
  return [
    `Contact: ${lead.contactName}${lead.designation ? `, ${lead.designation}` : ""}`,
    `Company: ${lead.companyName ?? "-"}`,
    `Requirement: ${lead.requirement ?? "-"}`,
    `Stage: ${lead.stage}, temperature: ${lead.temperature}`,
    "Recent conversation notes (newest first):",
    ...acts.map((a) => `- [${a.at.toISOString().slice(0, 10)} ${a.type}] ${a.summary}`),
  ].join("\n");
}

async function senderSignature(actor: Actor) {
  const company = await getCompany();
  const [u] = await db.select().from(users).where(eq(users.id, actor.id)).limit(1);
  return (
    company.emailSignature ??
    `${u?.name ?? actor.email}\n${company.name}${u?.phone ? `\n${u.phone}` : ""}\n${company.website ?? ""}`
  );
}

const EMAIL_SYSTEM =
  "You write concise, warm B2B sales emails for an Indian technology services company. " +
  "Use the conversation notes so the email feels personal. No hype, no emojis, no placeholders like [Name]. " +
  "Keep it under 180 words unless asked otherwise. End with the provided signature exactly.";

/** "Send proposal" after a call: AI drafts the email; the user picks decks from the repository. */
export async function draftIntroProposal(
  actor: Actor,
  leadId: string,
  opts: { docIds: string[]; instructions?: string },
) {
  const lead = await getLeadOrThrow(actor, leadId);
  const docs = await getDocumentsByIds(opts.docIds);
  const draft = await extract({
    schema: EmailDraft,
    system: EMAIL_SYSTEM,
    content: [
      {
        type: "text",
        text:
          `${await leadContext(lead)}\n\nAttached documents:\n` +
          (docs.map((d) => `- ${d.title}${d.description ? `: ${d.description}` : ""}`).join("\n") || "- none") +
          `\n\nExtra instructions from the salesperson: ${opts.instructions || "none"}` +
          `\n\nSignature:\n${await senderSignature(actor)}` +
          "\n\nWrite the proposal email that accompanies these attachments.",
      },
    ],
    effort: "medium",
  });
  const [p] = await db
    .insert(proposals)
    .values({
      leadId,
      kind: "intro",
      toEmail: lead.email,
      subject: draft.subject,
      body: draft.body,
      attachmentDocIds: docs.map((d) => d.id),
      createdById: actor.id,
    })
    .returning();
  return p;
}

export type CommercialLine = { description: string; amount: number };

/**
 * Commercial proposal. mode "template": fills the uploaded .docx sample format with client name,
 * amount and line items. mode "ai": the AI writes a detailed proposal, rendered to PDF.
 */
export async function draftCommercialProposal(
  actor: Actor,
  leadId: string,
  opts: {
    amount: number;
    lines?: CommercialLine[];
    mode: "template" | "ai";
    templateDocId?: string;
    validityDays?: number;
    notes?: string;
  },
) {
  assert(CAN.sendCommercials(actor), "Commercial proposals are sent by sales or admin.");
  const lead = await getLeadOrThrow(actor, leadId);
  const company = await getCompany();
  const gst = round2((opts.amount * company.defaultGstRate) / 100);
  const lines = opts.lines?.length ? opts.lines : [{ description: lead.requirement ?? "Professional services", amount: opts.amount }];
  const proposalNo = `${company.invoicePrefix}/QT/${new Date().toISOString().slice(0, 10).replace(/-/g, "")}/${lead.id.slice(0, 4).toUpperCase()}`;
  const date = new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "long", year: "numeric" });
  const clientName = lead.companyName ?? lead.contactName;

  let fileKey: string;
  let fileName: string;
  if (opts.mode === "template") {
    if (!opts.templateDocId) throw new Error("Pick a commercial proposal template from the document repository.");
    const { doc, data } = await readDocumentFile(opts.templateDocId);
    if (doc.category !== "template_commercial") throw new Error("That document is not a commercial proposal template.");
    const out = fillDocxTemplate(data, {
      proposal_no: proposalNo,
      date,
      client_name: clientName,
      company_name: lead.companyName ?? "",
      contact_name: lead.contactName,
      designation: lead.designation ?? "",
      city: lead.city ?? "",
      requirement: lead.requirement ?? "",
      amount: formatINR(opts.amount),
      gst_rate: company.defaultGstRate,
      gst_amount: formatINR(gst),
      total_amount: formatINR(opts.amount + gst),
      amount_words: amountInWords(opts.amount + gst),
      validity: `${opts.validityDays ?? 30} days`,
      notes: opts.notes ?? "",
      items: lines.map((l, i) => ({ sr: i + 1, description: l.description, amount: formatINR(l.amount) })),
      our_company: company.name,
      our_gstin: company.gstin,
    });
    fileName = `Commercial Proposal - ${clientName}.docx`.replace(/[\\/:*?"<>|]/g, "");
    fileKey = await putFile(newKey("proposals", fileName), out, DOCX_MIME);
  } else {
    const body = await generateText({
      system:
        "You write detailed, well-structured commercial proposals for an Indian IT services company. " +
        "Use markdown with # and ## headings and - bullets only (no tables). Sections: Executive summary, " +
        "Understanding of requirements, Proposed solution & scope, Deliverables, Timeline, Commercials, " +
        "Payment terms, Assumptions, Validity. Use the exact commercial figures given; do not invent prices.",
      prompt:
        `${await leadContext(lead)}\n\nOur company: ${company.name}\nProposal number: ${proposalNo}\nDate: ${date}\n` +
        `Commercial lines (excl. GST):\n${lines.map((l) => `- ${l.description}: ${formatINR(l.amount)}`).join("\n")}\n` +
        `Total excl. GST: ${formatINR(opts.amount)}; GST ${company.defaultGstRate}%: ${formatINR(gst)}; Grand total: ${formatINR(opts.amount + gst)}\n` +
        `Validity: ${opts.validityDays ?? 30} days\nNotes: ${opts.notes ?? "none"}`,
      effort: "high",
    });
    const pdf = await PdfWriter.create();
    pdf.text(company.name, { size: 18, bold: true });
    pdf.text(`Commercial Proposal for ${clientName}`, { size: 12 });
    pdf.text(`${proposalNo}  |  ${date}`, { size: 9, color: [0.4, 0.4, 0.45] });
    pdf.line();
    pdf.markdown(body);
    fileName = `Commercial Proposal - ${clientName}.pdf`.replace(/[\\/:*?"<>|]/g, "");
    fileKey = await putFile(newKey("proposals", fileName), await pdf.save(), "application/pdf");
  }

  const email = await extract({
    schema: EmailDraft,
    system: EMAIL_SYSTEM,
    content: [
      {
        type: "text",
        text:
          `${await leadContext(lead)}\n\nWe are sending our commercial proposal (${fileName}) for ${formatINR(opts.amount)} + GST, ` +
          `valid ${opts.validityDays ?? 30} days.\nSignature:\n${await senderSignature(actor)}\n\nWrite the covering email.`,
      },
    ],
    effort: "medium",
  });

  const [p] = await db
    .insert(proposals)
    .values({
      leadId,
      kind: "commercial",
      toEmail: lead.email,
      subject: email.subject,
      body: email.body,
      amount: opts.amount,
      generatedFileKey: fileKey,
      generatedFileName: fileName,
      createdById: actor.id,
    })
    .returning();
  if (!lead.estimatedValue) await db.update(leads).set({ estimatedValue: opts.amount }).where(eq(leads.id, leadId));
  return p;
}

export async function getProposal(actor: Actor, id: string) {
  const [p] = await db.select().from(proposals).where(eq(proposals.id, id)).limit(1);
  if (!p) throw new Error("Proposal not found");
  await getLeadOrThrow(actor, p.leadId);
  return p;
}

export async function updateProposalDraft(
  actor: Actor,
  id: string,
  patch: { toEmail?: string; cc?: string; subject?: string; body?: string; attachmentDocIds?: string[] },
) {
  const p = await getProposal(actor, id);
  if (p.status === "sent") throw new Error("This proposal was already sent.");
  const [u] = await db.update(proposals).set(patch).where(eq(proposals.id, id)).returning();
  return u;
}

/** Sends from the salesperson's own mailbox. Always triggered by a person pressing Send. */
export async function sendProposal(actor: Actor, id: string) {
  const p = await getProposal(actor, id);
  if (p.status === "sent") throw new Error("Already sent.");
  if (!p.toEmail) throw new Error("Add the recipient's email first.");
  const attachments: MailAttachment[] = [];
  for (const d of await getDocumentsByIds(p.attachmentDocIds)) {
    attachments.push({ filename: d.fileName, content: await getFile(d.fileKey), contentType: d.mimeType });
  }
  if (p.generatedFileKey && p.generatedFileName) {
    attachments.push({
      filename: p.generatedFileName,
      content: await getFile(p.generatedFileKey),
      contentType: p.generatedFileName.endsWith(".pdf") ? "application/pdf" : DOCX_MIME,
    });
  }
  const { via } = await sendMail({
    fromUserId: actor.id,
    to: p.toEmail,
    cc: p.cc ?? undefined,
    subject: p.subject,
    html: textToHtml(p.body),
    attachments,
  });
  await db.update(proposals).set({ status: "sent", sentAt: new Date() }).where(eq(proposals.id, id));
  await db.insert(activities).values({
    leadId: p.leadId,
    userId: actor.id,
    type: "email",
    summary: `${p.kind === "commercial" ? "Commercial proposal" : "Proposal"} sent to ${p.toEmail}: "${p.subject}"` +
      (attachments.length ? ` with ${attachments.map((a) => a.filename).join(", ")}` : "") + ` (via ${via})`,
  });
  await advanceStage(actor, p.leadId, p.kind === "commercial" ? "commercial_sent" : "proposal_sent");
  return { via };
}
