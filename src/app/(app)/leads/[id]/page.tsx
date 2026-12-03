import Link from "next/link";
import { eq } from "drizzle-orm";
import { requireActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { getLeadDetail, STAGES, STAGE_LABEL } from "@/lib/services/leads";
import { listDocuments, DOC_CATEGORY_LABEL } from "@/lib/services/documents";
import { CAN } from "@/lib/permissions";
import { GST_STATES } from "@/lib/gst";
import {
  completeFollowUpAction,
  createInvoiceAction,
  createSowAction,
  draftCommercialAction,
  draftIntroProposalAction,
  logActivityAction,
  reassignLeadAction,
  saveCustomerAction,
  updateLeadAction,
} from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { StageBadge, StatusBadge, TempBadge, fmtDate, inr } from "@/components/badges";

const ACT_ICON: Record<string, string> = { note: "📝", call: "📞", meeting: "🤝", email: "✉️", whatsapp: "💬", stage_change: "🔀", system: "⚙️" };

function Section({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="card group">
      <summary className="flex cursor-pointer list-none items-center justify-between font-semibold">
        {title}
        <span className="text-zinc-400 transition group-open:rotate-90">›</span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const d = await getLeadDetail(actor, id);
  const { lead } = d;
  const [docs, team] = await Promise.all([
    listDocuments(),
    db.select({ id: users.id, name: users.name, role: users.role }).from(users).where(eq(users.active, true)),
  ]);
  const decks = docs.filter((x) => !x.category.startsWith("template_"));
  const commercialTemplates = docs.filter((x) => x.category === "template_commercial");
  const sowTemplates = docs.filter((x) => x.category === "template_sow");
  const canBill = CAN.billing(actor);
  const pendingMilestones = d.milestones.filter((m) => m.status === "pending");
  const wa = lead.phone ? `https://wa.me/${lead.phone.replace(/\D/g, "").replace(/^(?=\d{10}$)/, "91")}` : null;

  return (
    <div className="space-y-4">
      <div className="card">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="h1 truncate">{lead.contactName}</h1>
            <p className="truncate text-sm text-zinc-500">
              {[lead.designation, lead.companyName, lead.city].filter(Boolean).join(" · ") || "—"}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              <StageBadge stage={lead.stage} />
              <TempBadge t={lead.temperature} />
              <span className="chip bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">via {lead.source.replace("_", " ")}</span>
            </div>
          </div>
          <div className="text-right text-xs text-zinc-500">
            <div className="text-base font-semibold text-zinc-900 dark:text-zinc-100">{inr(lead.estimatedValue)}</div>
            <div>Owner: {d.owner?.name ?? d.owner?.email}</div>
            <div>Added {fmtDate(lead.createdAt, true)}</div>
          </div>
        </div>
        {lead.requirement && <p className="mt-3 rounded-xl bg-zinc-50 p-3 text-sm dark:bg-zinc-800/50">🎯 {lead.requirement}</p>}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {lead.phone ? <a href={`tel:${lead.phone}`} className="btn-ghost">📞 Call</a> : <span />}
          {wa ? <a href={wa} target="_blank" className="btn-ghost">💬 WhatsApp</a> : <span />}
          {lead.email ? <a href={`mailto:${lead.email}`} className="btn-ghost">✉️ Email</a> : <span />}
        </div>
      </div>

      {/* Stage & temperature */}
      <ActionForm action={updateLeadAction} className="card grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input type="hidden" name="leadId" value={lead.id} />
        <div>
          <label className="label">Stage</label>
          <select name="stage" defaultValue={lead.stage} className="input">
            {STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Temperature</label>
          <select name="temperature" defaultValue={lead.temperature} className="input">
            <option value="hot">🔥 Hot</option><option value="warm">☀️ Warm</option><option value="cold">❄️ Cold</option>
          </select>
        </div>
        <div>
          <label className="label">Lost reason (if lost)</label>
          <input name="lostReason" defaultValue={lead.lostReason ?? ""} className="input" />
        </div>
        <div className="flex items-end"><SubmitButton className="btn-primary w-full">Update</SubmitButton></div>
      </ActionForm>

      <Section title="📝 Log conversation / follow-up" open>
        <ActionForm action={logActivityAction} className="grid gap-2 sm:grid-cols-2" resetOnSuccess>
          <input type="hidden" name="leadId" value={lead.id} />
          <select name="type" className="input" defaultValue="call">
            <option value="call">📞 Call</option><option value="meeting">🤝 Meeting</option><option value="whatsapp">💬 WhatsApp</option>
            <option value="email">✉️ Email</option><option value="note">📝 Note</option>
          </select>
          <input name="followUpAt" type="datetime-local" className="input" aria-label="Next follow-up" />
          <textarea name="summary" required rows={3} className="input sm:col-span-2" placeholder="What happened? What does the client want?" />
          <input name="followUpNote" className="input sm:col-span-2" placeholder="Follow-up note (optional)" />
          <SubmitButton>Save</SubmitButton>
        </ActionForm>
      </Section>

      {/* Proposal journey */}
      <Section title="📨 Send proposal (AI drafts the email)">
        <ActionForm action={draftIntroProposalAction} className="space-y-3">
          <input type="hidden" name="leadId" value={lead.id} />
          <div>
            <p className="label">Choose decks / documents to attach</p>
            {decks.length === 0 && <p className="text-sm text-zinc-500">No documents yet. <Link className="text-brand underline" href="/documents">Upload decks</Link>.</p>}
            <div className="grid gap-1.5 sm:grid-cols-2">
              {decks.map((doc) => (
                <label key={doc.id} className="flex items-center gap-2 rounded-xl border border-zinc-200 p-2 text-sm dark:border-zinc-700">
                  <input type="checkbox" name="docIds" value={doc.id} />
                  <span className="truncate">{doc.title}</span>
                  <span className="ml-auto shrink-0 text-xs text-zinc-400">{DOC_CATEGORY_LABEL[doc.category]}</span>
                </label>
              ))}
            </div>
          </div>
          <textarea name="instructions" rows={2} className="input" placeholder="Anything specific to mention? (optional)" />
          <SubmitButton>✨ Draft proposal email</SubmitButton>
        </ActionForm>
      </Section>

      {canBill && (
        <Section title="💰 Commercial proposal">
          <ActionForm action={draftCommercialAction} className="grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <div>
              <label className="label">Amount (₹, excl. GST) *</label>
              <input name="amount" required inputMode="numeric" defaultValue={lead.estimatedValue ?? ""} className="input" />
            </div>
            <div>
              <label className="label">Validity (days)</label>
              <input name="validityDays" type="number" defaultValue={30} className="input" />
            </div>
            <div>
              <label className="label">How to create it</label>
              <select name="mode" className="input" defaultValue={commercialTemplates.length ? "template" : "ai"}>
                <option value="template">Fill our sample format (template)</option>
                <option value="ai">AI writes a detailed proposal (PDF)</option>
              </select>
            </div>
            <div>
              <label className="label">Template</label>
              <select name="templateDocId" className="input">
                {commercialTemplates.length === 0 && <option value="">No templates uploaded</option>}
                {commercialTemplates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </div>
            <textarea name="notes" rows={2} className="input sm:col-span-2" placeholder="Notes: scope, payment terms, discounts… (optional)" />
            <SubmitButton>Create commercial proposal</SubmitButton>
          </ActionForm>
        </Section>
      )}

      {canBill && (
        <Section title={`🏢 Customer master & GST ${d.customer ? "✓" : "(needed for SOW & invoice)"}`}>
          <ActionForm action={saveCustomerAction} className="grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <div className="sm:col-span-2"><label className="label">Legal / billing name *</label><input name="name" required defaultValue={d.customer?.name ?? lead.companyName ?? ""} className="input" /></div>
            <div><label className="label">GSTIN</label><input name="gstin" defaultValue={d.customer?.gstin ?? ""} className="input uppercase" placeholder="27ABCDE1234F1Z5" /></div>
            <div>
              <label className="label">State (if no GSTIN)</label>
              <select name="stateCode" defaultValue={d.customer?.stateCode ?? ""} className="input">
                <option value="">— from GSTIN —</option>
                {Object.entries(GST_STATES).map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2"><label className="label">Billing address</label><textarea name="billingAddress" rows={2} defaultValue={d.customer?.billingAddress ?? ""} className="input" /></div>
            <div><label className="label">City</label><input name="city" defaultValue={d.customer?.city ?? lead.city ?? ""} className="input" /></div>
            <div><label className="label">PIN code</label><input name="pincode" defaultValue={d.customer?.pincode ?? ""} className="input" /></div>
            <div><label className="label">Accounts email</label><input name="email" type="email" defaultValue={d.customer?.email ?? lead.email ?? ""} className="input" /></div>
            <div className="flex items-end"><SubmitButton className="btn-primary w-full">Save customer</SubmitButton></div>
          </ActionForm>
        </Section>
      )}

      {canBill && (
        <Section title="📄 SOW & payment milestones">
          <ActionForm action={createSowAction} className="grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <div><label className="label">Total (₹, excl. GST) *</label><input name="totalAmount" required inputMode="numeric" defaultValue={lead.estimatedValue ?? ""} className="input" /></div>
            <div><label className="label">Signer email</label><input name="signerEmail" type="email" defaultValue={lead.email ?? ""} className="input" /></div>
            <div>
              <label className="label">How to create it</label>
              <select name="mode" className="input" defaultValue={sowTemplates.length ? "template" : "ai"}>
                <option value="template">Fill our SOW template</option>
                <option value="ai">AI drafts the SOW (PDF)</option>
              </select>
            </div>
            <div>
              <label className="label">Template</label>
              <select name="templateDocId" className="input">
                {sowTemplates.length === 0 && <option value="">No templates uploaded</option>}
                {sowTemplates.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </div>
            <textarea name="scope" rows={3} className="input sm:col-span-2" placeholder="Scope of work (key modules, deliverables, timeline)" />
            <div className="sm:col-span-2">
              <p className="label">Milestones (percent of total; must add up to 100)</p>
              {[["Advance on signing", 40], ["UAT / delivery", 40], ["Go-live", 20], ["", ""]].map(([name, pct], i) => (
                <div key={i} className="mb-1.5 grid grid-cols-[1fr_70px_140px] gap-1.5">
                  <input name="msName" defaultValue={name} className="input" placeholder="Milestone" />
                  <input name="msPercent" defaultValue={pct} inputMode="decimal" className="input" placeholder="%" />
                  <input name="msDue" type="date" className="input" />
                </div>
              ))}
            </div>
            <SubmitButton>Create SOW</SubmitButton>
          </ActionForm>
        </Section>
      )}

      {canBill && (
        <Section title="🧾 Raise GST invoice">
          <ActionForm action={createInvoiceAction} className="grid gap-2 sm:grid-cols-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <div className="sm:col-span-2">
              <label className="label">Bill a milestone</label>
              <select name="milestoneId" className="input">
                <option value="">— custom line item below —</option>
                {pendingMilestones.map((m) => <option key={m.id} value={m.id}>{m.name} · {inr(m.amount)}</option>)}
              </select>
            </div>
            <input name="description" className="input sm:col-span-2" placeholder="Description (custom item)" />
            <input name="rate" inputMode="numeric" className="input" placeholder="Amount ₹ (excl. GST)" />
            <input name="sac" className="input" placeholder="SAC (default from settings)" />
            <SubmitButton>Create invoice draft</SubmitButton>
          </ActionForm>
        </Section>
      )}

      {/* Records */}
      {(d.proposals.length > 0 || d.sows.length > 0 || d.invoices.length > 0 || d.milestones.length > 0) && (
        <div className="card space-y-3 text-sm">
          {d.proposals.length > 0 && (
            <div>
              <p className="h2 mb-1">Proposals</p>
              {d.proposals.map((p) => (
                <Link key={p.id} href={`/proposals/${p.id}`} className="flex items-center justify-between border-b border-zinc-100 py-1.5 last:border-0 dark:border-zinc-800">
                  <span className="truncate">{p.kind === "commercial" ? "💰" : "📨"} {p.subject}</span>
                  <StatusBadge s={p.status} />
                </Link>
              ))}
            </div>
          )}
          {d.sows.length > 0 && (
            <div>
              <p className="h2 mb-1">SOW</p>
              {d.sows.map((s) => (
                <Link key={s.id} href={`/sows/${s.id}`} className="flex items-center justify-between py-1.5">
                  <span className="truncate">{s.title} · {inr(s.totalAmount)}</span>
                  <StatusBadge s={s.status} />
                </Link>
              ))}
            </div>
          )}
          {d.milestones.length > 0 && (
            <div>
              <p className="h2 mb-1">Payment milestones</p>
              {d.milestones.map((m) => (
                <div key={m.id} className="flex items-center justify-between py-1">
                  <span>{m.name} {m.percent ? `(${m.percent}%)` : ""} · {inr(m.amount)} {m.dueDate ? `· due ${m.dueDate}` : ""}</span>
                  <StatusBadge s={m.status} />
                </div>
              ))}
            </div>
          )}
          {d.invoices.length > 0 && (
            <div>
              <p className="h2 mb-1">Invoices</p>
              {d.invoices.map((i) => (
                <Link key={i.id} href={`/invoices/${i.id}`} className="flex items-center justify-between py-1.5">
                  <span>{i.number} · {inr(i.total)} {i.amountPaid > 0 && i.status !== "paid" ? `(paid ${inr(i.amountPaid)})` : ""}</span>
                  <StatusBadge s={i.status} />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {d.followUps.some((f) => !f.done) && (
        <div className="card">
          <p className="h2 mb-2">Open follow-ups</p>
          {d.followUps.filter((f) => !f.done).map((f) => (
            <form key={f.id} action={completeFollowUpAction} className="flex items-center justify-between gap-2 py-1 text-sm">
              <input type="hidden" name="followUpId" value={f.id} />
              <input type="hidden" name="leadId" value={lead.id} />
              <span className={f.dueAt < new Date() ? "text-red-600" : ""}>⏰ {fmtDate(f.dueAt, true)} {f.note ? `· ${f.note}` : ""}</span>
              <button className="btn-ghost px-3 py-1 text-xs">Done</button>
            </form>
          ))}
        </div>
      )}

      <div className="card">
        <p className="h2 mb-3">Timeline</p>
        <ol className="space-y-3">
          {d.activities.map((a) => (
            <li key={a.id} className="flex gap-3 text-sm">
              <span className="text-base">{ACT_ICON[a.type]}</span>
              <div className="min-w-0">
                <p className="whitespace-pre-wrap">{a.summary}</p>
                <p className="text-xs text-zinc-500">{fmtDate(a.occurredAt, true)}{a.userName ? ` · ${a.userName}` : ""}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <Section title="✏️ Edit details">
        <ActionForm action={updateLeadAction} className="grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="leadId" value={lead.id} />
          {([
            ["contactName", "Contact name", lead.contactName],
            ["phone", "Phone", lead.phone],
            ["email", "Email", lead.email],
            ["companyName", "Company", lead.companyName],
            ["designation", "Designation", lead.designation],
            ["city", "City", lead.city],
            ["estimatedValue", "Estimated value (₹)", lead.estimatedValue],
          ] as const).map(([k, label, val]) => (
            <div key={k}><label className="label">{label}</label><input name={k} defaultValue={val ?? ""} className="input" /></div>
          ))}
          <div className="sm:col-span-2"><label className="label">Requirement</label><textarea name="requirement" rows={2} defaultValue={lead.requirement ?? ""} className="input" /></div>
          <SubmitButton>Save details</SubmitButton>
        </ActionForm>
      </Section>

      {(actor.role === "admin" || lead.ownerId === actor.id) && (
        <Section title="🤝 Hand over lead">
          <ActionForm action={reassignLeadAction} className="flex gap-2">
            <input type="hidden" name="leadId" value={lead.id} />
            <select name="ownerId" defaultValue={lead.ownerId} className="input">
              {team.map((u) => <option key={u.id} value={u.id}>{u.name ?? u.id} ({u.role})</option>)}
            </select>
            <SubmitButton>Assign</SubmitButton>
          </ActionForm>
        </Section>
      )}
    </div>
  );
}
