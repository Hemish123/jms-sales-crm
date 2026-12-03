import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { listLeads, STAGES, STAGE_LABEL, type Stage } from "@/lib/services/leads";
import { StageBadge, TempBadge, fmtDate, inr } from "@/components/badges";

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ q?: string; stage?: string; temp?: string }> }) {
  const actor = await requireActor();
  const sp = await searchParams;
  const stage = STAGES.includes(sp.stage as Stage) ? (sp.stage as Stage) : undefined;
  const rows = await listLeads(actor, { q: sp.q, stage, temperature: sp.temp });
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ q: sp.q, stage: sp.stage, temp: sp.temp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/leads?${p}`;
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="h1">Leads</h1>
        <Link href="/leads/new" className="btn-primary">+ Add lead</Link>
      </div>
      <form className="flex gap-2">
        <input name="q" defaultValue={sp.q} placeholder="Search name, company, phone, email" className="input" />
        {stage && <input type="hidden" name="stage" value={stage} />}
        <button className="btn-ghost">Search</button>
      </form>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Link href={qs({ stage: undefined })} className={`chip shrink-0 py-1.5 ${!stage ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>All</Link>
        {STAGES.map((s) => (
          <Link key={s} href={qs({ stage: s })} className={`chip shrink-0 py-1.5 ${stage === s ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>{STAGE_LABEL[s]}</Link>
        ))}
        {(["hot", "warm", "cold"] as const).map((t) => (
          <Link key={t} href={qs({ temp: sp.temp === t ? undefined : t })} className={`chip shrink-0 py-1.5 capitalize ${sp.temp === t ? "bg-zinc-800 text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>{t}</Link>
        ))}
      </div>
      <div className="space-y-2">
        {rows.length === 0 && <p className="card text-sm text-zinc-500">No leads yet. Add one here or just tell the chat.</p>}
        {rows.map((l) => (
          <Link key={l.id} href={`/leads/${l.id}`} className="card flex items-start justify-between gap-3 hover:ring-brand/30">
            <div className="min-w-0">
              <div className="truncate font-semibold">{l.contactName}</div>
              <div className="truncate text-sm text-zinc-500">{l.companyName ?? "—"}{l.phone ? ` · ${l.phone}` : ""}</div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <StageBadge stage={l.stage} />
                <TempBadge t={l.temperature} />
              </div>
            </div>
            <div className="shrink-0 text-right text-xs text-zinc-500">
              <div className="font-medium text-zinc-800 dark:text-zinc-200">{inr(l.estimatedValue)}</div>
              {l.nextFollowUpAt && <div>⏰ {fmtDate(l.nextFollowUpAt, true)}</div>}
              {actor.role === "admin" && <div>{l.ownerName}</div>}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
