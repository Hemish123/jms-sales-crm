import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { getProposal } from "@/lib/services/proposals";
import { listDocuments } from "@/lib/services/documents";
import { getLeadOrThrow } from "@/lib/services/leads";
import { saveProposalAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { StatusBadge, fmtDate, inr } from "@/components/badges";

export default async function ProposalPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const p = await getProposal(actor, id);
  const lead = await getLeadOrThrow(actor, p.leadId);
  const docs = (await listDocuments()).filter((d) => !d.category.startsWith("template_"));
  const sent = p.status === "sent";
  return (
    <div className="space-y-4">
      <Link href={`/leads/${lead.id}`} className="text-sm text-brand">← {lead.contactName}</Link>
      <div className="flex items-center justify-between">
        <h1 className="h1">{p.kind === "commercial" ? "Commercial proposal" : "Proposal email"}</h1>
        <StatusBadge s={p.status} />
      </div>
      {p.generatedFileKey && (
        <a href={`/api/files/proposal/${p.id}`} target="_blank" className="card flex items-center justify-between text-sm">
          <span>📎 {p.generatedFileName}</span>
          <span className="text-brand">Open {p.amount ? `· ${inr(p.amount)} + GST` : ""}</span>
        </a>
      )}
      <ActionForm action={saveProposalAction} className="card space-y-3">
        <input type="hidden" name="proposalId" value={p.id} />
        <div className="grid gap-2 sm:grid-cols-2">
          <div><label className="label">To</label><input name="toEmail" type="email" required defaultValue={p.toEmail ?? ""} disabled={sent} className="input" /></div>
          <div><label className="label">Cc</label><input name="cc" defaultValue={p.cc ?? ""} disabled={sent} className="input" /></div>
        </div>
        <div><label className="label">Subject</label><input name="subject" defaultValue={p.subject} disabled={sent} className="input" /></div>
        <div><label className="label">Message (AI draft — edit freely)</label><textarea name="body" rows={12} defaultValue={p.body} disabled={sent} className="input font-[inherit]" /></div>
        <div>
          <p className="label">Attachments</p>
          <div className="grid gap-1.5 sm:grid-cols-2">
            {docs.map((d) => (
              <label key={d.id} className="flex items-center gap-2 rounded-xl border border-zinc-200 p-2 text-sm dark:border-zinc-700">
                <input type="checkbox" name="docIds" value={d.id} defaultChecked={p.attachmentDocIds.includes(d.id)} disabled={sent} />
                <span className="truncate">{d.title}</span>
              </label>
            ))}
          </div>
        </div>
        {sent ? (
          <p className="text-sm text-emerald-700">Sent {fmtDate(p.sentAt, true)}</p>
        ) : (
          <div className="flex gap-2">
            <SubmitButton name="intent" value="save" className="btn-ghost">Save draft</SubmitButton>
            <SubmitButton name="intent" value="send">✉️ Send from my mailbox</SubmitButton>
          </div>
        )}
      </ActionForm>
    </div>
  );
}
