import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireActor } from "@/lib/auth";
import { db } from "@/lib/db";
import { customers, payments } from "@/lib/db/schema";
import { getInvoice } from "@/lib/services/billing";
import { cancelInvoiceAction, recordPaymentAction, sendInvoiceAction } from "@/app/actions";
import { ActionForm, SubmitButton } from "@/components/form";
import { StatusBadge, inr } from "@/components/badges";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireActor();
  const { id } = await params;
  const inv = await getInvoice(actor, id);
  const [customer] = await db.select().from(customers).where(eq(customers.id, inv.customerId));
  const pays = await db.select().from(payments).where(eq(payments.invoiceId, id)).orderBy(desc(payments.receivedOn));
  const balance = Math.round((inv.total - inv.amountPaid) * 100) / 100;
  return (
    <div className="space-y-4">
      <Link href={`/leads/${inv.leadId}`} className="text-sm text-brand">← Lead</Link>
      <div className="flex items-center justify-between">
        <h1 className="h1">{inv.number}</h1>
        <StatusBadge s={inv.status} />
      </div>
      <div className="card space-y-1.5 text-sm">
        <div className="font-semibold">{customer.name}</div>
        <div className="text-zinc-500">GSTIN {customer.gstin ?? "unregistered"} · Issued {inv.issueDate} · Due {inv.dueDate}</div>
        {inv.items.map((it, i) => (
          <div key={i} className="flex justify-between"><span>{it.description} (SAC {it.sac})</span><span>{inr(it.qty * it.rate)}</span></div>
        ))}
        <hr className="border-zinc-100 dark:border-zinc-800" />
        <div className="flex justify-between"><span>Taxable value</span><span>{inr(inv.subtotal)}</span></div>
        {inv.igst > 0 ? (
          <div className="flex justify-between"><span>IGST {inv.gstRate}%</span><span>{inr(inv.igst)}</span></div>
        ) : (
          <>
            <div className="flex justify-between"><span>CGST {inv.gstRate / 2}%</span><span>{inr(inv.cgst)}</span></div>
            <div className="flex justify-between"><span>SGST {inv.gstRate / 2}%</span><span>{inr(inv.sgst)}</span></div>
          </>
        )}
        <div className="flex justify-between text-base font-bold"><span>Total</span><span>{inr(inv.total)}</span></div>
        <div className="flex justify-between"><span>Received</span><span>{inr(inv.amountPaid)}</span></div>
        <div className="flex justify-between font-semibold"><span>Balance</span><span>{inr(balance)}</span></div>
        <a href={`/api/files/invoice/${inv.id}`} target="_blank" className="block pt-2 text-brand">📎 Download PDF</a>
      </div>

      {inv.status !== "cancelled" && (
        <ActionForm action={sendInvoiceAction} className="card flex flex-col gap-2 sm:flex-row">
          <input type="hidden" name="invoiceId" value={inv.id} />
          <input name="to" type="email" defaultValue={customer.email ?? ""} className="input" placeholder="Send to" />
          <SubmitButton>✉️ {inv.status === "draft" ? "Send invoice" : "Resend"}</SubmitButton>
        </ActionForm>
      )}

      {balance > 0 && inv.status !== "draft" && inv.status !== "cancelled" && (
        <ActionForm action={recordPaymentAction} className="card grid gap-2 sm:grid-cols-2" resetOnSuccess>
          <p className="font-semibold sm:col-span-2">Record payment</p>
          <input type="hidden" name="invoiceId" value={inv.id} />
          <input name="amount" required inputMode="decimal" defaultValue={balance} className="input" placeholder="Amount" />
          <input name="receivedOn" type="date" defaultValue={new Date().toISOString().slice(0, 10)} className="input" />
          <select name="mode" className="input"><option value="bank_transfer">Bank transfer</option><option value="upi">UPI</option><option value="cheque">Cheque</option><option value="card">Card</option><option value="other">Other</option></select>
          <input name="reference" className="input" placeholder="UTR / cheque no." />
          <SubmitButton>Save payment</SubmitButton>
        </ActionForm>
      )}

      {pays.length > 0 && (
        <div className="card text-sm">
          <p className="h2 mb-2">Payments</p>
          {pays.map((p) => (
            <div key={p.id} className="flex justify-between py-1"><span>{p.receivedOn} · {p.mode.replace("_", " ")} {p.reference ? `· ${p.reference}` : ""}</span><span>{inr(p.amount)}</span></div>
          ))}
        </div>
      )}

      {actor.role === "admin" && inv.amountPaid === 0 && inv.status !== "cancelled" && (
        <form action={cancelInvoiceAction}>
          <input type="hidden" name="invoiceId" value={inv.id} />
          <button className="text-sm text-red-600">Cancel invoice</button>
        </form>
      )}
    </div>
  );
}
