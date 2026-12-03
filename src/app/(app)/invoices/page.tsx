import Link from "next/link";
import { requireActor } from "@/lib/auth";
import { listInvoices } from "@/lib/services/billing";
import { StatusBadge, inr } from "@/components/badges";

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<{ o?: string }> }) {
  const actor = await requireActor();
  const { o } = await searchParams;
  const rows = await listInvoices(actor, { outstandingOnly: o === "1" });
  const today = new Date().toISOString().slice(0, 10);
  const outstanding = rows.filter((r) => r.status === "sent" || r.status === "partially_paid").reduce((s, r) => s + r.total - r.amountPaid, 0);
  return (
    <div className="space-y-4">
      <h1 className="h1">Invoices & payments</h1>
      <div className="card flex items-center justify-between">
        <span className="text-sm text-zinc-500">Outstanding</span>
        <span className="text-lg font-bold">{inr(outstanding)}</span>
      </div>
      <div className="flex gap-2">
        <Link href="/invoices" className={`chip py-1.5 ${o !== "1" ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>All</Link>
        <Link href="/invoices?o=1" className={`chip py-1.5 ${o === "1" ? "bg-brand text-white" : "bg-white ring-1 ring-black/10 dark:bg-zinc-900"}`}>Unpaid</Link>
      </div>
      <p className="text-xs text-zinc-500">Invoices are raised from a lead (milestone or custom item), or by asking the chat.</p>
      <div className="space-y-2">
        {rows.map((r) => {
          const overdue = (r.status === "sent" || r.status === "partially_paid") && r.dueDate && r.dueDate < today;
          return (
            <Link key={r.id} href={`/invoices/${r.id}`} className="card flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-semibold">{r.number}</div>
                <div className="truncate text-sm text-zinc-500">{r.customerName} · {r.issueDate}</div>
                {overdue && <div className="text-xs font-medium text-red-600">Overdue since {r.dueDate}</div>}
              </div>
              <div className="text-right">
                <div className="font-semibold">{inr(r.total)}</div>
                <StatusBadge s={r.status} />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
