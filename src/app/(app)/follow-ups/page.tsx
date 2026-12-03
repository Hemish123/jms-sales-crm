import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { listFollowUps } from "@/lib/services/leads";
import { completeFollowUpAction } from "@/app/actions";
import { StageBadge, fmtDate } from "@/components/badges";

export default async function FollowUpsPage() {
  const actor = await requireActor();
  const [overdue, today, upcoming] = await Promise.all([
    listFollowUps(actor, "overdue"),
    listFollowUps(actor, "today"),
    listFollowUps(actor, "upcoming"),
  ]);
  const todayIds = new Set(today.map((t) => t.id));
  const groups = [
    { title: "Overdue", rows: overdue.filter((r) => !todayIds.has(r.id)), tone: "text-red-600" },
    { title: "Today", rows: today, tone: "text-brand" },
    { title: "Upcoming", rows: upcoming.filter((r) => !todayIds.has(r.id)), tone: "text-zinc-500" },
  ];
  return (
    <div className="space-y-5">
      <h1 className="h1">Follow-ups</h1>
      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className={`h2 ${g.tone}`}>{g.title} ({g.rows.length})</h2>
          {g.rows.length === 0 && <p className="text-sm text-zinc-400">Nothing here.</p>}
          {g.rows.map((f) => (
            <div key={f.id} className="card flex items-center justify-between gap-3">
              <Link href={`/leads/${f.leadId}`} className="min-w-0">
                <div className="truncate font-semibold">{f.contactName} <span className="font-normal text-zinc-500">{f.companyName ? `· ${f.companyName}` : ""}</span></div>
                <div className="text-sm text-zinc-500">⏰ {fmtDate(f.dueAt, true)} {f.note ? `· ${f.note}` : ""}</div>
                <div className="mt-1 flex gap-1.5"><StageBadge stage={f.stage} />{actor.role === "admin" && <span className="chip bg-zinc-100 text-zinc-600">{f.assigneeName}</span>}</div>
              </Link>
              <div className="flex shrink-0 flex-col gap-1.5">
                {f.phone && <a href={`tel:${f.phone}`} className="btn-ghost px-3 py-1.5 text-xs">📞 Call</a>}
                <form action={completeFollowUpAction}>
                  <input type="hidden" name="followUpId" value={f.id} />
                  <button className="btn-ghost w-full px-3 py-1.5 text-xs">✓ Done</button>
                </form>
              </div>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}
