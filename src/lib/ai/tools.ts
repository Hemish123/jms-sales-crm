import "server-only";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import type Anthropic from "@anthropic-ai/sdk";
import { db } from "../db";
import { users, type UiAction } from "../db/schema";
import type { Actor } from "../permissions";
import * as leadsSvc from "../services/leads";
import * as docsSvc from "../services/documents";
import * as proposalsSvc from "../services/proposals";
import * as billingSvc from "../services/billing";
import { pipelineSummary } from "../services/dashboard";

type ToolCtx = { actor: Actor; ui: UiAction[]; source: "chat" | "voice" };
type ToolDef<S extends z.ZodType> = {
  name: string;
  description: string;
  schema: S;
  run: (input: z.infer<S>, ctx: ToolCtx) => Promise<unknown>;
};
const tool = <S extends z.ZodType>(t: ToolDef<S>) => t;

const isoDate = z.string().describe("ISO 8601 date-time with timezone offset, e.g. 2026-12-03T11:00:00+05:30");
const leadId = z.string().describe("Lead id (uuid) from search_leads or create_lead");
const stage = z.enum(leadsSvc.STAGES);
const temperature = z.enum(leadsSvc.TEMPERATURES);

export const TOOLS = [
  tool({
    name: "search_leads",
    description:
      "Find leads by name, company, email or phone, or list them by stage/temperature. Use before acting on a lead the user names. Returns at most `limit` rows.",
    schema: z.object({
      query: z.string().optional(),
      stage: stage.optional(),
      temperature: temperature.optional(),
      limit: z.number().int().min(1).max(50).optional(),
    }),
    run: async (i, { actor }) =>
      leadsSvc.listLeads(actor, { q: i.query, stage: i.stage, temperature: i.temperature, limit: i.limit ?? 10 }),
  }),
  tool({
    name: "get_lead",
    description: "Full lead record: details, conversation timeline, follow-ups, proposals, SOWs, milestones and invoices.",
    schema: z.object({ lead_id: leadId }),
    run: async (i, { actor }) => {
      const d = await leadsSvc.getLeadDetail(actor, i.lead_id);
      return { ...d, activities: d.activities.slice(0, 20) };
    },
  }),
  tool({
    name: "check_duplicate",
    description: "Check whether a lead with this email or phone already exists. Call before create_lead.",
    schema: z.object({ email: z.string().optional(), phone: z.string().optional() }),
    run: async (i) => leadsSvc.findDuplicates(i.email, i.phone),
  }),
  tool({
    name: "create_lead",
    description:
      "Create a lead owned by the current user. Needs contact_name and at least one of email or phone. Date/time is recorded automatically.",
    schema: z.object({
      contact_name: z.string(),
      email: z.string().optional(),
      phone: z.string().optional(),
      company_name: z.string().optional(),
      designation: z.string().optional(),
      city: z.string().optional(),
      requirement: z.string().optional().describe("What the lead wants"),
      first_conversation: z.string().optional().describe("Summary of the first conversation, if the user described one"),
      estimated_value: z.number().optional().describe("Deal size in INR, excl. GST"),
      temperature: temperature.optional(),
      next_follow_up_at: isoDate.optional(),
      source: z.enum(leadsSvc.SOURCES).optional().describe("Defaults to chat (or voice when the user spoke)"),
    }),
    run: async (i, { actor, ui, source }) => {
      const lead = await leadsSvc.createLead(actor, {
        contactName: i.contact_name,
        email: i.email,
        phone: i.phone,
        companyName: i.company_name,
        designation: i.designation,
        city: i.city,
        requirement: i.requirement,
        firstConversation: i.first_conversation,
        estimatedValue: i.estimated_value,
        temperature: i.temperature,
        nextFollowUpAt: i.next_follow_up_at ? new Date(i.next_follow_up_at) : null,
        source: i.source ?? source,
      });
      ui.push({ type: "lead", leadId: lead.id, label: `${lead.contactName}${lead.companyName ? ` · ${lead.companyName}` : ""}` });
      return { id: lead.id, stage: lead.stage, createdAt: lead.createdAt };
    },
  }),
  tool({
    name: "update_lead",
    description: "Update lead fields or move its stage (hot/warm/cold, follow-up, qualified, negotiation, won, lost...). Lost needs lost_reason.",
    schema: z.object({
      lead_id: leadId,
      stage: stage.optional(),
      temperature: temperature.optional(),
      lost_reason: z.string().optional(),
      contact_name: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
      company_name: z.string().optional(),
      designation: z.string().optional(),
      city: z.string().optional(),
      requirement: z.string().optional(),
      estimated_value: z.number().optional(),
    }),
    run: async (i, { actor, ui }) => {
      const l = await leadsSvc.updateLead(actor, i.lead_id, {
        stage: i.stage,
        temperature: i.temperature,
        lostReason: i.lost_reason,
        contactName: i.contact_name,
        email: i.email,
        phone: i.phone,
        companyName: i.company_name,
        designation: i.designation,
        city: i.city,
        requirement: i.requirement,
        estimatedValue: i.estimated_value,
      });
      ui.push({ type: "lead", leadId: l.id, label: l.contactName });
      return { id: l.id, stage: l.stage, temperature: l.temperature };
    },
  }),
  tool({
    name: "log_activity",
    description: "Record a call, meeting, email, WhatsApp or note on a lead's timeline.",
    schema: z.object({
      lead_id: leadId,
      type: z.enum(["note", "call", "meeting", "email", "whatsapp"]),
      summary: z.string(),
      occurred_at: isoDate.optional(),
    }),
    run: async (i, { actor }) =>
      leadsSvc.logActivity(actor, i.lead_id, i.type, i.summary, i.occurred_at ? new Date(i.occurred_at) : undefined),
  }),
  tool({
    name: "schedule_follow_up",
    description: "Schedule a follow-up reminder on a lead for its owner.",
    schema: z.object({ lead_id: leadId, due_at: isoDate, note: z.string().optional() }),
    run: async (i, { actor }) => leadsSvc.scheduleFollowUp(actor, i.lead_id, new Date(i.due_at), i.note),
  }),
  tool({
    name: "list_follow_ups",
    description: "List open follow-ups for the user (admin: whole team).",
    schema: z.object({ range: z.enum(["overdue", "today", "upcoming", "all_open"]) }),
    run: async (i, { actor }) => leadsSvc.listFollowUps(actor, i.range),
  }),
  tool({
    name: "complete_follow_up",
    description: "Mark a follow-up done, optionally logging what happened.",
    schema: z.object({ follow_up_id: z.string(), outcome: z.string().optional() }),
    run: async (i, { actor }) => {
      await leadsSvc.completeFollowUp(actor, i.follow_up_id, i.outcome);
      return { ok: true };
    },
  }),
  tool({
    name: "list_documents",
    description: "List the document repository: sales decks, case studies, brochures, commercial and SOW templates.",
    schema: z.object({ category: z.enum(docsSvc.DOC_CATEGORIES).optional(), query: z.string().optional() }),
    run: async (i) =>
      (await docsSvc.listDocuments({ category: i.category, q: i.query })).map((d) => ({
        id: d.id,
        title: d.title,
        category: d.category,
        description: d.description,
        fileName: d.fileName,
      })),
  }),
  tool({
    name: "draft_proposal_email",
    description:
      "Draft the proposal email after a call, attaching chosen decks from the repository. Creates a DRAFT the user reviews and sends with one tap. Never says it was sent.",
    schema: z.object({
      lead_id: leadId,
      document_ids: z.array(z.string()).describe("Ids from list_documents"),
      instructions: z.string().optional().describe("Anything the user wants the email to say"),
    }),
    run: async (i, { actor, ui }) => {
      const p = await proposalsSvc.draftIntroProposal(actor, i.lead_id, { docIds: i.document_ids, instructions: i.instructions });
      ui.push({ type: "proposal_draft", proposalId: p.id, label: p.subject });
      return { proposal_id: p.id, to: p.toEmail, subject: p.subject, status: "draft - awaiting user review" };
    },
  }),
  tool({
    name: "draft_commercial_proposal",
    description:
      "Create a commercial proposal for a lead. mode=template fills the uploaded sample format (.docx) with client name, amount and lines; mode=ai writes a detailed proposal PDF. Creates a DRAFT email + file for review.",
    schema: z.object({
      lead_id: leadId,
      amount: z.number().describe("Total in INR excluding GST"),
      lines: z.array(z.object({ description: z.string(), amount: z.number() })).optional(),
      mode: z.enum(["template", "ai"]),
      template_document_id: z.string().optional().describe("Required for mode=template; category template_commercial"),
      validity_days: z.number().int().optional(),
      notes: z.string().optional(),
    }),
    run: async (i, { actor, ui }) => {
      const p = await proposalsSvc.draftCommercialProposal(actor, i.lead_id, {
        amount: i.amount,
        lines: i.lines,
        mode: i.mode,
        templateDocId: i.template_document_id,
        validityDays: i.validity_days,
        notes: i.notes,
      });
      ui.push({ type: "proposal_draft", proposalId: p.id, label: p.generatedFileName ?? p.subject });
      return { proposal_id: p.id, file: p.generatedFileName, status: "draft - awaiting user review" };
    },
  }),
  tool({
    name: "save_customer_details",
    description:
      "Save the customer master (legal name, GSTIN, billing address, state) for a lead. Required before SOW/invoice. State is derived from GSTIN when given.",
    schema: z.object({
      lead_id: leadId,
      name: z.string().describe("Legal/billing company name"),
      gstin: z.string().optional(),
      pan: z.string().optional(),
      billing_address: z.string().optional(),
      city: z.string().optional(),
      state_code: z.string().optional().describe("2-digit GST state code, only if no GSTIN"),
      pincode: z.string().optional(),
      email: z.string().optional().describe("Accounts/billing email"),
    }),
    run: async (i, { actor }) =>
      leadsSvc.upsertCustomerForLead(actor, i.lead_id, {
        name: i.name,
        gstin: i.gstin,
        pan: i.pan,
        billingAddress: i.billing_address,
        city: i.city,
        stateCode: i.state_code,
        pincode: i.pincode,
        email: i.email,
      }),
  }),
  tool({
    name: "create_sow",
    description:
      "Create a Statement of Work with payment milestones (percent or amount each; must add up to total). mode=template uses an uploaded SOW .docx; mode=ai drafts it. Creates a DRAFT for the user to send for e-signature.",
    schema: z.object({
      lead_id: leadId,
      total_amount: z.number().describe("INR excl. GST"),
      milestones: z
        .array(
          z.object({
            name: z.string(),
            percent: z.number().optional(),
            amount: z.number().optional(),
            due_date: z.string().optional().describe("YYYY-MM-DD"),
          }),
        )
        .min(1),
      scope: z.string().optional(),
      mode: z.enum(["template", "ai"]),
      template_document_id: z.string().optional(),
      signer_email: z.string().optional(),
    }),
    run: async (i, { actor, ui }) => {
      const s = await billingSvc.createSow(actor, i.lead_id, {
        totalAmount: i.total_amount,
        milestones: i.milestones.map((m) => ({ name: m.name, percent: m.percent, amount: m.amount, dueDate: m.due_date })),
        scope: i.scope,
        mode: i.mode,
        templateDocId: i.template_document_id,
        signerEmail: i.signer_email,
      });
      ui.push({ type: "sow_draft", sowId: s.id, label: s.title });
      return { sow_id: s.id, status: "draft - user sends it for signature" };
    },
  }),
  tool({
    name: "create_invoice",
    description:
      "Raise a GST tax invoice for a lead, either for a milestone (milestone_id) or custom items. CGST+SGST or IGST is decided automatically. Creates a DRAFT the user sends.",
    schema: z.object({
      lead_id: leadId,
      milestone_id: z.string().optional(),
      items: z
        .array(z.object({ description: z.string(), qty: z.number().optional(), rate: z.number(), sac: z.string().optional() }))
        .optional(),
    }),
    run: async (i, { actor, ui }) => {
      const inv = await billingSvc.createInvoice(actor, i.lead_id, {
        milestoneId: i.milestone_id,
        items: i.items?.map((x) => ({ description: x.description, qty: x.qty ?? 1, rate: x.rate, sac: x.sac ?? "" })),
      });
      ui.push({ type: "invoice_draft", invoiceId: inv.id, label: `${inv.number} · Rs. ${inv.total.toLocaleString("en-IN")}` });
      return { invoice_id: inv.id, number: inv.number, subtotal: inv.subtotal, cgst: inv.cgst, sgst: inv.sgst, igst: inv.igst, total: inv.total, status: "draft" };
    },
  }),
  tool({
    name: "record_payment",
    description: "Record a payment received against an invoice. Updates invoice and milestone status.",
    schema: z.object({
      invoice_id: z.string(),
      amount: z.number(),
      received_on: z.string().optional().describe("YYYY-MM-DD, default today"),
      mode: z.enum(["bank_transfer", "upi", "cheque", "card", "other"]).optional(),
      reference: z.string().optional().describe("UTR / cheque number"),
    }),
    run: async (i, { actor }) =>
      billingSvc.recordPayment(actor, i.invoice_id, { amount: i.amount, receivedOn: i.received_on, mode: i.mode, reference: i.reference }),
  }),
  tool({
    name: "list_invoices",
    description: "List invoices visible to the user; outstanding_only for unpaid, overdue_only for past due.",
    schema: z.object({ outstanding_only: z.boolean().optional(), overdue_only: z.boolean().optional() }),
    run: async (i, { actor }) =>
      i.overdue_only ? billingSvc.listOverdueInvoices(actor) : billingSvc.listInvoices(actor, { outstandingOnly: i.outstanding_only }),
  }),
  tool({
    name: "pipeline_summary",
    description: "Pipeline numbers: leads by stage/temperature/owner, win rate, invoiced, collected, outstanding, overdue follow-ups.",
    schema: z.object({ days: z.number().int().optional().describe("Look-back window, default 30") }),
    run: async (i, { actor }) => pipelineSummary(actor, i.days ?? 30),
  }),
  tool({
    name: "list_team",
    description: "List active team members (id, name, role) — for handing a lead over.",
    schema: z.object({}),
    run: async () =>
      db.select({ id: users.id, name: users.name, email: users.email, role: users.role }).from(users).where(and(eq(users.active, true))),
  }),
  tool({
    name: "reassign_lead",
    description: "Hand a lead over to another team member (e.g. telesales → salesperson). Owner or admin only.",
    schema: z.object({ lead_id: leadId, user_id: z.string() }),
    run: async (i, { actor }) => {
      await leadsSvc.reassignLead(actor, i.lead_id, i.user_id);
      return { ok: true };
    },
  }),
];

/** Anthropic tool definitions, generated once from the Zod schemas (stable order keeps the prompt cache warm). */
export const TOOL_DEFS: Anthropic.Beta.BetaTool[] = TOOLS.map((t) => {
  const { $schema: _ignored, ...schema } = z.toJSONSchema(t.schema) as Record<string, unknown>;
  return {
    name: t.name,
    description: t.description,
    input_schema: schema as Anthropic.Beta.BetaTool["input_schema"],
  };
});

export async function runTool(name: string, input: unknown, ctx: ToolCtx): Promise<{ content: string; isError: boolean }> {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return { content: `Unknown tool ${name}`, isError: true };
  const parsed = t.schema.safeParse(input);
  if (!parsed.success) return { content: `Invalid input: ${parsed.error.message}`, isError: true };
  try {
    const out = await (t.run as (i: unknown, c: ToolCtx) => Promise<unknown>)(parsed.data, ctx);
    return { content: JSON.stringify(out ?? { ok: true }), isError: false };
  } catch (e) {
    return { content: e instanceof Error ? e.message : String(e), isError: true };
  }
}
