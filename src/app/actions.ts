"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireActor, signOut } from "@/lib/auth";
import * as leadsSvc from "@/lib/services/leads";
import * as docsSvc from "@/lib/services/documents";
import * as proposalsSvc from "@/lib/services/proposals";
import * as billingSvc from "@/lib/services/billing";
import * as usersSvc from "@/lib/services/users";
import { getCompany, saveCompany } from "@/lib/services/settings";
import { CAN, assert, type Role } from "@/lib/permissions";
import type { CompanySettings } from "@/lib/db/schema";

export type ActionState = { ok?: boolean; error?: string; message?: string } | undefined;

const s = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
};
const n = (f: FormData, k: string) => {
  const v = s(f, k);
  return v ? Number(v.replace(/,/g, "")) : undefined;
};
/** <input type="datetime-local"> has no timezone; read it in the business timezone (default IST). */
const dt = (f: FormData, k: string) => {
  const v = s(f, k);
  if (!v) return undefined;
  const hasZone = /([zZ]|[+-]\d{2}:\d{2})$/.test(v);
  return new Date(hasZone ? v : `${v.length === 16 ? v + ":00" : v}${process.env.APP_TZ_OFFSET ?? "+05:30"}`);
};

async function attempt(fn: () => Promise<unknown>, okMessage?: string): Promise<ActionState> {
  try {
    await fn();
    return { ok: true, message: okMessage };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    return { error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

// ---------- Leads ----------
export async function createLeadAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  let id = "";
  const res = await attempt(async () => {
    const lead = await leadsSvc.createLead(actor, {
      contactName: s(f, "contactName") ?? "",
      email: s(f, "email"),
      phone: s(f, "phone"),
      companyName: s(f, "companyName"),
      designation: s(f, "designation"),
      city: s(f, "city"),
      website: s(f, "website"),
      requirement: s(f, "requirement"),
      firstConversation: s(f, "firstConversation"),
      estimatedValue: n(f, "estimatedValue"),
      temperature: (s(f, "temperature") as "warm") ?? "warm",
      source: (s(f, "source") as "form") ?? "form",
      nextFollowUpAt: dt(f, "nextFollowUpAt") ?? null,
      cardImageKey: s(f, "cardImageKey"),
    });
    id = lead.id;
  });
  if (res?.error) return res;
  redirect(`/leads/${id}`);
}

export async function updateLeadAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "leadId")!;
  const res = await attempt(
    () =>
      leadsSvc.updateLead(actor, id, {
        stage: s(f, "stage") as leadsSvc.Stage | undefined,
        temperature: s(f, "temperature") as "hot" | undefined,
        lostReason: s(f, "lostReason"),
        contactName: s(f, "contactName"),
        email: f.has("email") ? (s(f, "email") ?? null) : undefined,
        phone: f.has("phone") ? (s(f, "phone") ?? null) : undefined,
        companyName: f.has("companyName") ? (s(f, "companyName") ?? null) : undefined,
        designation: f.has("designation") ? (s(f, "designation") ?? null) : undefined,
        city: f.has("city") ? (s(f, "city") ?? null) : undefined,
        requirement: f.has("requirement") ? (s(f, "requirement") ?? null) : undefined,
        estimatedValue: f.has("estimatedValue") ? (n(f, "estimatedValue") ?? null) : undefined,
      }),
    "Saved",
  );
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function logActivityAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "leadId")!;
  const res = await attempt(async () => {
    await leadsSvc.logActivity(actor, id, (s(f, "type") as "note") ?? "note", s(f, "summary") ?? "");
    const fu = dt(f, "followUpAt");
    if (fu) await leadsSvc.scheduleFollowUp(actor, id, fu, s(f, "followUpNote"));
  }, "Logged");
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function completeFollowUpAction(f: FormData) {
  const actor = await requireActor();
  await leadsSvc.completeFollowUp(actor, s(f, "followUpId")!, s(f, "outcome"));
  revalidatePath("/follow-ups");
  if (s(f, "leadId")) revalidatePath(`/leads/${s(f, "leadId")}`);
}

export async function reassignLeadAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "leadId")!;
  const res = await attempt(() => leadsSvc.reassignLead(actor, id, s(f, "ownerId")!), "Handed over");
  revalidatePath(`/leads/${id}`);
  return res;
}

export async function saveCustomerAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "leadId")!;
  const res = await attempt(
    () =>
      leadsSvc.upsertCustomerForLead(actor, id, {
        name: s(f, "name") ?? "",
        gstin: s(f, "gstin"),
        pan: s(f, "pan"),
        billingAddress: s(f, "billingAddress"),
        city: s(f, "city"),
        stateCode: s(f, "stateCode"),
        pincode: s(f, "pincode"),
        email: s(f, "email"),
        phone: s(f, "phone"),
      }),
    "Customer details saved",
  );
  revalidatePath(`/leads/${id}`);
  return res;
}

// ---------- Proposals ----------
export async function draftIntroProposalAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  let pid = "";
  const res = await attempt(async () => {
    const p = await proposalsSvc.draftIntroProposal(actor, s(f, "leadId")!, {
      docIds: f.getAll("docIds").map(String),
      instructions: s(f, "instructions"),
    });
    pid = p.id;
  });
  if (res?.error) return res;
  redirect(`/proposals/${pid}`);
}

export async function draftCommercialAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  let pid = "";
  const res = await attempt(async () => {
    const p = await proposalsSvc.draftCommercialProposal(actor, s(f, "leadId")!, {
      amount: n(f, "amount") ?? 0,
      mode: (s(f, "mode") as "template" | "ai") ?? "template",
      templateDocId: s(f, "templateDocId"),
      validityDays: n(f, "validityDays"),
      notes: s(f, "notes"),
    });
    pid = p.id;
  });
  if (res?.error) return res;
  redirect(`/proposals/${pid}`);
}

export async function saveProposalAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "proposalId")!;
  const send = f.get("intent") === "send";
  const res = await attempt(async () => {
    await proposalsSvc.updateProposalDraft(actor, id, {
      toEmail: s(f, "toEmail"),
      cc: s(f, "cc") ?? "",
      subject: s(f, "subject"),
      body: s(f, "body"),
      attachmentDocIds: f.getAll("docIds").map(String),
    });
    if (send) await proposalsSvc.sendProposal(actor, id);
  }, send ? "Sent" : "Draft saved");
  revalidatePath(`/proposals/${id}`);
  return res;
}

// ---------- SOW / milestones / invoices / payments ----------
export async function createSowAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const leadId = s(f, "leadId")!;
  let sid = "";
  const res = await attempt(async () => {
    const names = f.getAll("msName").map(String);
    const pcts = f.getAll("msPercent").map(String);
    const dues = f.getAll("msDue").map(String);
    const ms = names
      .map((name, i) => ({ name: name.trim(), percent: Number(pcts[i] || 0), dueDate: dues[i] || undefined }))
      .filter((m) => m.name);
    const sow = await billingSvc.createSow(actor, leadId, {
      totalAmount: n(f, "totalAmount") ?? 0,
      scope: s(f, "scope"),
      mode: (s(f, "mode") as "template" | "ai") ?? "ai",
      templateDocId: s(f, "templateDocId"),
      signerEmail: s(f, "signerEmail"),
      milestones: ms,
    });
    sid = sow.id;
  });
  if (res?.error) return res;
  redirect(`/sows/${sid}`);
}

export async function sendSowAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "sowId")!;
  const res = await attempt(() => billingSvc.sendSowForSignature(actor, id, s(f, "message")), "Sent for signature");
  revalidatePath(`/sows/${id}`);
  return res;
}

export async function createInvoiceAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const leadId = s(f, "leadId")!;
  let iid = "";
  const res = await attempt(async () => {
    const milestoneId = s(f, "milestoneId");
    const items = milestoneId
      ? undefined
      : [{ description: s(f, "description") ?? "", sac: s(f, "sac") ?? "", qty: n(f, "qty") ?? 1, rate: n(f, "rate") ?? 0 }];
    const inv = await billingSvc.createInvoice(actor, leadId, { milestoneId, items });
    iid = inv.id;
  });
  if (res?.error) return res;
  redirect(`/invoices/${iid}`);
}

export async function sendInvoiceAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "invoiceId")!;
  const res = await attempt(() => billingSvc.sendInvoice(actor, id, s(f, "to")), "Invoice sent");
  revalidatePath(`/invoices/${id}`);
  return res;
}

export async function recordPaymentAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const id = s(f, "invoiceId")!;
  const res = await attempt(
    () =>
      billingSvc.recordPayment(actor, id, {
        amount: n(f, "amount") ?? 0,
        receivedOn: s(f, "receivedOn"),
        mode: s(f, "mode") as "upi" | undefined,
        reference: s(f, "reference"),
      }),
    "Payment recorded",
  );
  revalidatePath(`/invoices/${id}`);
  return res;
}

export async function cancelInvoiceAction(f: FormData) {
  const actor = await requireActor();
  await billingSvc.cancelInvoice(actor, s(f, "invoiceId")!);
  revalidatePath(`/invoices/${s(f, "invoiceId")}`);
}

// ---------- Documents ----------
export async function uploadDocumentAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const file = f.get("file");
  if (!(file instanceof File) || !file.size) return { error: "Choose a file" };
  const res = await attempt(
    async () =>
      docsSvc.uploadDocument(actor, {
        title: s(f, "title") ?? file.name,
        description: s(f, "description"),
        category: (s(f, "category") as docsSvc.DocCategory) ?? "deck",
        fileName: file.name,
        mimeType: file.type,
        data: Buffer.from(await file.arrayBuffer()),
      }),
    "Uploaded",
  );
  revalidatePath("/documents");
  return res;
}

export async function deleteDocumentAction(f: FormData) {
  const actor = await requireActor();
  await docsSvc.deleteDocument(actor, s(f, "id")!);
  revalidatePath("/documents");
}

// ---------- Admin ----------
export async function inviteUserAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  let msg = "User added. They can now sign in with Microsoft or Google.";
  const res = await attempt(async () => {
    const out = await usersSvc.inviteUser(actor, {
      email: s(f, "email") ?? "",
      name: s(f, "name"),
      role: (s(f, "role") as Role) ?? "sales",
      phone: s(f, "phone"),
    });
    if (out.emailSent) {
      msg =
        out.via === "dev-log"
          ? `User added. Welcome email logged in dev console (${out.loginUrl}).`
          : `User added and welcome email sent (via ${out.via}).`;
    } else if (out.emailError) {
      msg = `User added, but welcome email failed: ${out.emailError}`;
    }
  });
  revalidatePath("/admin/users");
  return res?.error ? res : { ok: true, message: msg };
}

export async function updateUserAction(f: FormData) {
  const actor = await requireActor();
  await usersSvc.updateUser(actor, s(f, "userId")!, {
    role: s(f, "role") as Role | undefined,
    active: f.has("active") ? f.get("active") === "true" : undefined,
  });
  revalidatePath("/admin/users");
}

export async function saveSettingsAction(_: ActionState, f: FormData): Promise<ActionState> {
  const actor = await requireActor();
  const res = await attempt(async () => {
    assert(CAN.manageSettings(actor), "Only the admin can change settings.");
    const current = await getCompany();
    const next: CompanySettings = { ...current };
    for (const k of [
      "name", "gstin", "pan", "address", "state", "stateCode", "email", "phone", "website", "bankName",
      "bankAccount", "bankIfsc", "bankBranch", "invoicePrefix", "defaultSac", "invoiceTerms", "emailSignature",
    ] as const) {
      const v = s(f, k);
      if (v !== undefined) (next as Record<string, unknown>)[k] = v;
    }
    next.defaultGstRate = n(f, "defaultGstRate") ?? current.defaultGstRate;
    next.paymentTermsDays = n(f, "paymentTermsDays") ?? current.paymentTermsDays;
    if (next.gstin) next.gstin = next.gstin.toUpperCase();
    await saveCompany(next);
  }, "Settings saved");
  revalidatePath("/admin/settings");
  return res;
}

export async function signOutAction() {
  await signOut({ redirectTo: "/login" });
}
