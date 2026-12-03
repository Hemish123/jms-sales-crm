import "server-only";
import { and, asc, desc, eq, ilike, inArray, lt, gte, lte, or, sql, type SQL } from "drizzle-orm";
import { db } from "../db";
import {
  activities,
  customers,
  followUps,
  invoices,
  leads,
  milestones,
  proposals,
  sows,
  users,
} from "../db/schema";
import { CAN, ForbiddenError, assert, withScope, type Actor } from "../permissions";
import { stateCodeFromGstin, GST_STATES } from "../gst";

export const STAGES = [
  "new",
  "contacted",
  "follow_up",
  "qualified",
  "proposal_sent",
  "commercial_sent",
  "negotiation",
  "won",
  "lost",
] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  new: "New",
  contacted: "Contacted",
  follow_up: "Follow-up",
  qualified: "Qualified",
  proposal_sent: "Proposal sent",
  commercial_sent: "Commercial sent",
  negotiation: "Negotiation",
  won: "Won",
  lost: "Lost",
};
export const TEMPERATURES = ["cold", "warm", "hot"] as const;
export const SOURCES = ["chat", "voice", "form", "card_scan", "referral", "website", "event", "other"] as const;

export type LeadInput = {
  contactName: string;
  email?: string | null;
  phone?: string | null;
  companyName?: string | null;
  designation?: string | null;
  city?: string | null;
  website?: string | null;
  source?: (typeof SOURCES)[number];
  requirement?: string | null;
  estimatedValue?: number | null;
  temperature?: (typeof TEMPERATURES)[number];
  firstConversation?: string | null;
  nextFollowUpAt?: Date | null;
  cardImageKey?: string | null;
};

const clean = (s?: string | null) => (s && s.trim() ? s.trim() : null);

export async function findDuplicates(email?: string | null, phone?: string | null) {
  const conds: SQL[] = [];
  if (clean(email)) conds.push(eq(sql`lower(${leads.email})`, email!.trim().toLowerCase()));
  const digits = (phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length === 10) conds.push(sql`right(regexp_replace(${leads.phone}, '\\D', '', 'g'), 10) = ${digits}`);
  if (!conds.length) return [];
  return db
    .select({ id: leads.id, contactName: leads.contactName, companyName: leads.companyName, ownerId: leads.ownerId })
    .from(leads)
    .where(or(...conds))
    .limit(5);
}

/** The person who adds a lead becomes its owner. Created date/time is set automatically. */
export async function createLead(actor: Actor, input: LeadInput) {
  if (!clean(input.contactName)) throw new Error("Contact name is required.");
  if (!clean(input.email) && !clean(input.phone)) throw new Error("Add at least an email or a phone number.");

  return db.transaction(async (tx) => {
    const [lead] = await tx
      .insert(leads)
      .values({
        contactName: input.contactName.trim(),
        email: clean(input.email)?.toLowerCase() ?? null,
        phone: clean(input.phone),
        companyName: clean(input.companyName),
        designation: clean(input.designation),
        city: clean(input.city),
        website: clean(input.website),
        source: input.source ?? "form",
        requirement: clean(input.requirement),
        estimatedValue: input.estimatedValue ?? null,
        temperature: input.temperature ?? "warm",
        ownerId: actor.id,
        createdById: actor.id,
        nextFollowUpAt: input.nextFollowUpAt ?? null,
        cardImageKey: input.cardImageKey ?? null,
      })
      .returning();

    await tx.insert(activities).values({
      leadId: lead.id,
      userId: actor.id,
      type: "system",
      summary: `Lead created via ${lead.source.replace("_", " ")} by ${actor.name ?? actor.email}`,
    });
    if (clean(input.firstConversation)) {
      await tx.insert(activities).values({
        leadId: lead.id,
        userId: actor.id,
        type: "call",
        summary: input.firstConversation!.trim(),
      });
    }
    if (input.nextFollowUpAt) {
      await tx.insert(followUps).values({
        leadId: lead.id,
        assigneeId: actor.id,
        dueAt: input.nextFollowUpAt,
        note: "First follow-up",
      });
    }
    return lead;
  });
}

export async function listLeads(
  actor: Actor,
  f: { q?: string; stage?: Stage; temperature?: string; ownerId?: string; limit?: number } = {},
) {
  const conds: SQL[] = [];
  if (f.q) {
    const like = `%${f.q.trim()}%`;
    conds.push(
      or(
        ilike(leads.contactName, like),
        ilike(leads.companyName, like),
        ilike(leads.email, like),
        ilike(leads.phone, like),
      )!,
    );
  }
  if (f.stage) conds.push(eq(leads.stage, f.stage));
  if (f.temperature) conds.push(eq(leads.temperature, f.temperature as "hot"));
  if (f.ownerId) conds.push(eq(leads.ownerId, f.ownerId));
  return db
    .select({
      id: leads.id,
      contactName: leads.contactName,
      companyName: leads.companyName,
      email: leads.email,
      phone: leads.phone,
      stage: leads.stage,
      temperature: leads.temperature,
      estimatedValue: leads.estimatedValue,
      nextFollowUpAt: leads.nextFollowUpAt,
      createdAt: leads.createdAt,
      updatedAt: leads.updatedAt,
      ownerName: users.name,
      ownerId: leads.ownerId,
    })
    .from(leads)
    .leftJoin(users, eq(users.id, leads.ownerId))
    .where(withScope(actor, conds.length ? and(...conds) : undefined))
    .orderBy(desc(leads.updatedAt))
    .limit(Math.min(f.limit ?? 100, 500));
}

export async function getLeadOrThrow(actor: Actor, id: string) {
  const [lead] = await db.select().from(leads).where(withScope(actor, eq(leads.id, id))).limit(1);
  if (!lead) throw new ForbiddenError("Lead not found or not visible to you.");
  return lead;
}

export async function getLeadDetail(actor: Actor, id: string) {
  const lead = await getLeadOrThrow(actor, id);
  const [owner, customer, acts, fups, props, sowRows, ms, invs] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email }).from(users).where(eq(users.id, lead.ownerId)).then((r) => r[0]),
    lead.customerId ? db.select().from(customers).where(eq(customers.id, lead.customerId)).then((r) => r[0] ?? null) : null,
    db
      .select({
        id: activities.id,
        type: activities.type,
        summary: activities.summary,
        occurredAt: activities.occurredAt,
        userName: users.name,
      })
      .from(activities)
      .leftJoin(users, eq(users.id, activities.userId))
      .where(eq(activities.leadId, id))
      .orderBy(desc(activities.occurredAt))
      .limit(200),
    db.select().from(followUps).where(eq(followUps.leadId, id)).orderBy(asc(followUps.dueAt)),
    db.select().from(proposals).where(eq(proposals.leadId, id)).orderBy(desc(proposals.createdAt)),
    db.select().from(sows).where(eq(sows.leadId, id)).orderBy(desc(sows.createdAt)),
    db.select().from(milestones).where(eq(milestones.leadId, id)).orderBy(asc(milestones.sortOrder)),
    db.select().from(invoices).where(eq(invoices.leadId, id)).orderBy(desc(invoices.createdAt)),
  ]);
  return { lead, owner, customer, activities: acts, followUps: fups, proposals: props, sows: sowRows, milestones: ms, invoices: invs };
}

export type LeadPatch = Partial<Omit<LeadInput, "firstConversation" | "cardImageKey">> & {
  stage?: Stage;
  lostReason?: string | null;
};

export async function updateLead(actor: Actor, id: string, patch: LeadPatch) {
  const lead = await getLeadOrThrow(actor, id);
  const set: Partial<typeof leads.$inferInsert> = { updatedAt: new Date() };
  for (const k of ["contactName", "email", "phone", "companyName", "designation", "city", "website", "requirement", "lostReason"] as const) {
    if (patch[k] !== undefined) set[k] = clean(patch[k] as string | null) as never;
  }
  if (patch.estimatedValue !== undefined) set.estimatedValue = patch.estimatedValue;
  if (patch.temperature) set.temperature = patch.temperature;
  if (patch.source) set.source = patch.source;
  if (patch.nextFollowUpAt !== undefined) set.nextFollowUpAt = patch.nextFollowUpAt;
  if (patch.stage && patch.stage !== lead.stage) {
    if (patch.stage === "lost" && !clean(patch.lostReason) && !lead.lostReason)
      throw new Error("Please give a reason when marking a lead as lost.");
    set.stage = patch.stage;
  }
  const [updated] = await db.update(leads).set(set).where(eq(leads.id, id)).returning();

  const changes: string[] = [];
  if (set.stage) changes.push(`Stage: ${STAGE_LABEL[lead.stage]} → ${STAGE_LABEL[set.stage as Stage]}`);
  if (set.temperature && set.temperature !== lead.temperature) changes.push(`Temperature: ${lead.temperature} → ${set.temperature}`);
  if (changes.length) {
    await db.insert(activities).values({
      leadId: id,
      userId: actor.id,
      type: "stage_change",
      summary: changes.join("; ") + (set.stage === "lost" && set.lostReason ? ` (reason: ${set.lostReason})` : ""),
    });
  }
  return updated;
}

/** Moves a lead forward automatically, never backwards. */
export async function advanceStage(actor: Actor, id: string, to: Stage) {
  const lead = await getLeadOrThrow(actor, id);
  if (lead.stage === "lost" || lead.stage === "won") return lead;
  if (STAGES.indexOf(to) > STAGES.indexOf(lead.stage)) return updateLead(actor, id, { stage: to });
  return lead;
}

export async function logActivity(
  actor: Actor,
  leadId: string,
  type: "note" | "call" | "meeting" | "email" | "whatsapp",
  summary: string,
  occurredAt?: Date,
) {
  const lead = await getLeadOrThrow(actor, leadId);
  const [a] = await db
    .insert(activities)
    .values({ leadId, userId: actor.id, type, summary: summary.trim(), occurredAt: occurredAt ?? new Date() })
    .returning();
  await db.update(leads).set({ updatedAt: new Date() }).where(eq(leads.id, leadId));
  if (lead.stage === "new" && (type === "call" || type === "meeting" || type === "email" || type === "whatsapp")) {
    await updateLead(actor, leadId, { stage: "contacted" });
  }
  return a;
}

export async function scheduleFollowUp(actor: Actor, leadId: string, dueAt: Date, note?: string) {
  const lead = await getLeadOrThrow(actor, leadId);
  const [f] = await db
    .insert(followUps)
    .values({ leadId, assigneeId: lead.ownerId, dueAt, note: clean(note) })
    .returning();
  // Keep the lead's "next follow-up" pointing at the earliest open follow-up.
  const [next] = await db
    .select({ dueAt: followUps.dueAt })
    .from(followUps)
    .where(and(eq(followUps.leadId, leadId), eq(followUps.done, false)))
    .orderBy(asc(followUps.dueAt))
    .limit(1);
  await db.update(leads).set({ nextFollowUpAt: next?.dueAt ?? dueAt, updatedAt: new Date() }).where(eq(leads.id, leadId));
  if (["new", "contacted"].includes(lead.stage)) await updateLead(actor, leadId, { stage: "follow_up" });
  return f;
}

export async function completeFollowUp(actor: Actor, followUpId: string, outcome?: string) {
  const [f] = await db.select().from(followUps).where(eq(followUps.id, followUpId)).limit(1);
  if (!f) throw new Error("Follow-up not found");
  await getLeadOrThrow(actor, f.leadId);
  await db.update(followUps).set({ done: true, doneAt: new Date() }).where(eq(followUps.id, followUpId));
  if (clean(outcome)) await logActivity(actor, f.leadId, "call", outcome!);
  const [next] = await db
    .select({ dueAt: followUps.dueAt })
    .from(followUps)
    .where(and(eq(followUps.leadId, f.leadId), eq(followUps.done, false)))
    .orderBy(asc(followUps.dueAt))
    .limit(1);
  await db.update(leads).set({ nextFollowUpAt: next?.dueAt ?? null }).where(eq(leads.id, f.leadId));
}

export async function listFollowUps(actor: Actor, range: "overdue" | "today" | "upcoming" | "all_open" = "all_open") {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay.getTime() + 86_400_000);
  const conds: SQL[] = [eq(followUps.done, false)];
  if (actor.role !== "admin") conds.push(eq(followUps.assigneeId, actor.id));
  if (range === "overdue") conds.push(lt(followUps.dueAt, now));
  if (range === "today") conds.push(gte(followUps.dueAt, startOfDay), lt(followUps.dueAt, endOfDay));
  if (range === "upcoming") conds.push(gte(followUps.dueAt, now));
  return db
    .select({
      id: followUps.id,
      dueAt: followUps.dueAt,
      note: followUps.note,
      leadId: leads.id,
      contactName: leads.contactName,
      companyName: leads.companyName,
      phone: leads.phone,
      stage: leads.stage,
      assigneeName: users.name,
    })
    .from(followUps)
    .innerJoin(leads, eq(leads.id, followUps.leadId))
    .leftJoin(users, eq(users.id, followUps.assigneeId))
    .where(and(...conds))
    .orderBy(asc(followUps.dueAt))
    .limit(100);
}

export async function reassignLead(actor: Actor, leadId: string, newOwnerId: string) {
  // Telesales may hand a qualified lead to a salesperson; admins may reassign anything.
  const lead = await getLeadOrThrow(actor, leadId);
  if (!CAN.reassignLeads(actor)) {
    assert(lead.ownerId === actor.id, "Only the owner or an admin can hand over this lead.");
  }
  const [target] = await db.select().from(users).where(and(eq(users.id, newOwnerId), eq(users.active, true))).limit(1);
  if (!target) throw new Error("That user does not exist or is inactive.");
  await db.update(leads).set({ ownerId: newOwnerId, updatedAt: new Date() }).where(eq(leads.id, leadId));
  await db.insert(activities).values({
    leadId,
    userId: actor.id,
    type: "system",
    summary: `Lead handed over to ${target.name ?? target.email}`,
  });
}

export type CustomerInput = {
  name: string;
  gstin?: string | null;
  pan?: string | null;
  billingAddress?: string | null;
  city?: string | null;
  state?: string | null;
  stateCode?: string | null;
  pincode?: string | null;
  email?: string | null;
  phone?: string | null;
};

/** Creates (or updates) the customer master record linked to a lead — needed before SOW and invoices. */
export async function upsertCustomerForLead(actor: Actor, leadId: string, input: CustomerInput) {
  const lead = await getLeadOrThrow(actor, leadId);
  const gstin = clean(input.gstin)?.toUpperCase() ?? null;
  const stateCode = clean(input.stateCode) ?? stateCodeFromGstin(gstin);
  const values = {
    name: input.name.trim(),
    gstin,
    pan: clean(input.pan)?.toUpperCase() ?? (gstin ? gstin.slice(2, 12) : null),
    billingAddress: clean(input.billingAddress),
    city: clean(input.city),
    stateCode,
    state: clean(input.state) ?? (stateCode ? GST_STATES[stateCode] : null),
    pincode: clean(input.pincode),
    email: clean(input.email) ?? lead.email,
    phone: clean(input.phone) ?? lead.phone,
  };
  if (lead.customerId) {
    const [c] = await db.update(customers).set(values).where(eq(customers.id, lead.customerId)).returning();
    return c;
  }
  let existing = gstin ? (await db.select().from(customers).where(eq(customers.gstin, gstin)).limit(1))[0] : undefined;
  if (!existing) {
    [existing] = await db.insert(customers).values({ ...values, createdById: actor.id }).returning();
  }
  await db.update(leads).set({ customerId: existing.id, updatedAt: new Date() }).where(eq(leads.id, leadId));
  await db.insert(activities).values({
    leadId,
    userId: actor.id,
    type: "system",
    summary: `Linked to customer master: ${existing.name}${existing.gstin ? ` (GSTIN ${existing.gstin})` : ""}`,
  });
  return existing;
}

export async function listCustomers(actor: Actor, q?: string) {
  const visibleLeadCustomerIds = actor.role === "admin"
    ? undefined
    : db.select({ id: leads.customerId }).from(leads).where(withScope(actor));
  const conds: SQL[] = [];
  if (q) conds.push(ilike(customers.name, `%${q}%`));
  if (visibleLeadCustomerIds) conds.push(inArray(customers.id, visibleLeadCustomerIds));
  return db.select().from(customers).where(conds.length ? and(...conds) : undefined).orderBy(asc(customers.name)).limit(200);
}

export function dueBetween(from: Date, to: Date) {
  return and(gte(leads.nextFollowUpAt, from), lte(leads.nextFollowUpAt, to));
}
