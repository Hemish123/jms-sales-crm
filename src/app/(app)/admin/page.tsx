import { requireActor } from "@/lib/auth";
import { pipelineSummary } from "@/lib/services/dashboard";
import { STAGES, STAGE_LABEL } from "@/lib/services/leads";
import { listOverdueInvoices } from "@/lib/services/billing";
import { inr } from "@/components/badges";
import Link from "next/link";

export default async function AdminDashboard({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const actor = await requireActor();
  const days = Number((await searchParams).d ?? 30) || 30;
  const [s, overdue] = await Promise.all([pipelineSummary(actor, days), listOverdueInvoices(actor)]);
  const maxCount = Math.max(1, ...s.byStage.map((x) => x.count));
  const tiles = [
    { label: `New leads (${days}d)`, value: String(s.newLeads) },
    { label: "Open pipeline", value: inr(s.openPipelineValue) },
    { label: "Win rate", value: s.winRate == null ? "—" : `${s.winRate}%` },
    { label: "Overdue follow-ups", value: String(s.overdueFollowUps), alert: s.overdueFollowUps > 0 },
    { label: `Invoiced (${days}d)`, value: inr(s.billing.invoiced) },
    { label: "Collected (all time)", value: inr(s.billing.collected) },
    { label: "Outstanding", value: inr(s.billing.outstanding) },
    { label: "Overdue payments", value: inr(s.billing.overdue), alert: s.billing.overdue > 0 },
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="h1">Sales dashboard</h1>
        <div className="flex gap-1">
          {[7, 30, 90].map((d) => (
            <Link key={d} href={`/admin?d=${d}`} className={`chip py-1.5 ${d === days ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>{d}d</Link>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="card">
            <div className="text-xs text-zinc-500">{t.label}</div>
            <div className={`mt-1 text-lg font-bold ${t.alert ? "text-red-600" : ""}`}>{t.value}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <p className="h2 mb-3">Pipeline by stage</p>
        <div className="space-y-2">
          {STAGES.map((st) => {
            const row = s.byStage.find((x) => x.stage === st);
            const count = row?.count ?? 0;
            return (
              <Link key={st} href={`/leads?stage=${st}`} className="grid grid-cols-[110px_1fr_auto] items-center gap-2 text-sm">
                <span className="text-zinc-600 dark:text-zinc-400">{STAGE_LABEL[st]}</span>
                <span className="h-5 rounded-md bg-zinc-100 dark:bg-zinc-800">
                  <span className="block h-5 rounded-md bg-brand" style={{ width: `${(count / maxCount) * 100}%`, minWidth: count ? 6 : 0 }} />
                </span>
                <span className="w-32 text-right tabular-nums">{count} · {inr(row?.value ?? 0)}</span>
              </Link>
            );
          })}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <p className="h2 mb-3">Team performance</p>
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr><th className="py-1">Person</th><th>Role</th><th className="text-right">Leads</th><th className="text-right">New ({days}d)</th><th className="text-right">Won</th><th className="text-right">Lost</th><th className="text-right">Open value</th></tr>
          </thead>
          <tbody>
            {s.byOwner.map((o) => (
              <tr key={o.ownerId} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="py-1.5">{o.name}</td><td className="capitalize">{o.role}</td>
                <td className="text-right tabular-nums">{o.total}</td><td className="text-right tabular-nums">{o.newInPeriod}</td>
                <td className="text-right tabular-nums">{o.won}</td><td className="text-right tabular-nums">{o.lost}</td>
                <td className="text-right tabular-nums">{inr(o.openValue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="card text-sm">
          <p className="h2 mb-2">Open leads by temperature</p>
          {(["hot", "warm", "cold"] as const).map((t) => (
            <Link key={t} href={`/leads?temp=${t}`} className="flex justify-between py-1 capitalize"><span>{t === "hot" ? "🔥" : t === "warm" ? "☀️" : "❄️"} {t}</span><b>{s.byTemperature.find((x) => x.temperature === t)?.count ?? 0}</b></Link>
          ))}
        </div>
        <div className="card text-sm">
          <p className="h2 mb-2">Overdue payments</p>
          {overdue.length === 0 && <p className="text-zinc-500">None 🎉</p>}
          {overdue.slice(0, 8).map((i) => (
            <Link key={i.id} href={`/invoices/${i.id}`} className="flex justify-between py-1"><span className="truncate">{i.customerName} · {i.number}</span><span className="text-red-600">{inr(i.total - i.amountPaid)}</span></Link>
          ))}
        </div>
      </div>
    </div>
  );
}
