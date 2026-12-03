import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { requireActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { milestones } from "@/lib/db/schema";
import { getSow } from "@/lib/services/billing";
import { getLeadOrThrow } from "@/lib/services/leads";
import { sendSowAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { StatusBadge, fmtDate, inr } from "@/components/badges";

export default async function SowPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const s = await getSow(actor, id);
  const lead = await getLeadOrThrow(actor, s.leadId);
  const ms = await db.select().from(milestones).where(eq(milestones.sowId, s.id)).orderBy(asc(milestones.sortOrder));
  return (
    <div className="space-y-4">
      <Link href={`/leads/${lead.id}`} className="text-sm text-brand">← {lead.contactName}</Link>
      <div className="flex items-center justify-between gap-2">
        <h1 className="h1">{s.title}</h1>
        <StatusBadge s={s.status} />
      </div>
      <div className="card space-y-2 text-sm">
        <div className="flex justify-between"><span className="text-zinc-500">Contract value</span><b>{inr(s.totalAmount)} + GST</b></div>
        {s.fileKey && <a href={`/api/files/sow/${s.id}`} target="_blank" className="block text-brand">📎 {s.fileName}</a>}
        {s.status === "signed" && (
          <>
            <p className="text-emerald-700">✅ Signed by {s.signedName} on {fmtDate(s.signedAt, true)}</p>
            <a href={`/api/files/sow-cert/${s.id}`} target="_blank" className="block text-brand">📎 Signature certificate</a>
          </>
        )}
      </div>
      <div className="card text-sm">
        <p className="h2 mb-2">Payment milestones</p>
        {ms.map((m) => (
          <div key={m.id} className="flex justify-between border-b border-zinc-100 py-1.5 last:border-0 dark:border-zinc-800">
            <span>{m.name} ({m.percent}%) {m.dueDate ? `· ${m.dueDate}` : ""}</span>
            <span className="flex items-center gap-2">{inr(m.amount)} <StatusBadge s={m.status} /></span>
          </div>
        ))}
      </div>
      {s.status !== "signed" && (
        <ActionForm action={sendSowAction} className="card space-y-2">
          <input type="hidden" name="sowId" value={s.id} />
          <p className="text-sm">Sends the SOW to <b>{s.signerEmail ?? "(no email)"}</b> with a secure link to sign online.</p>
          <textarea name="message" rows={4} className="input" placeholder="Optional covering message" />
          <SubmitButton>✍️ {s.status === "sent" ? "Resend" : "Send"} for signature</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
