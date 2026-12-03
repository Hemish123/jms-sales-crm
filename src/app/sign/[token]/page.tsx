import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { sows, milestones } from "@/lib/db/schema";
import { signSowByToken } from "@/lib/services/billing";
import { getCompany } from "@/lib/services/settings";
import { fmtDate, inr } from "@/components/badges";

/** Public page the client opens from the email to review and e-sign the SOW. */
export default async function SignPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ e?: string }> }) {
  const { token } = await params;
  const { e } = await searchParams;
  const [s] = await db.select().from(sows).where(eq(sows.signToken, token)).limit(1);
  if (!s) return <main className="mx-auto max-w-lg p-6"><p className="card">This link is invalid or has expired.</p></main>;
  const company = await getCompany();
  const ms = await db.select().from(milestones).where(eq(milestones.sowId, s.id));

  async function sign(f: FormData) {
    "use server";
    const h = await headers();
    const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";
    const decline = f.get("intent") === "decline";
    try {
      await signSowByToken(token, String(f.get("name") ?? ""), ip, decline);
    } catch (err) {
      const { redirect } = await import("next/navigation");
      redirect(`/sign/${token}?e=${encodeURIComponent(err instanceof Error ? err.message : "Failed")}`);
    }
    revalidatePath(`/sign/${token}`);
  }

  return (
    <main className="mx-auto max-w-lg space-y-4 p-6">
      <div>
        <p className="text-sm text-zinc-500">{company.name}</p>
        <h1 className="h1">{s.title}</h1>
      </div>
      <div className="card space-y-2 text-sm">
        <div className="flex justify-between"><span>Contract value</span><b>{inr(s.totalAmount)} + GST</b></div>
        {ms.map((m) => <div key={m.id} className="flex justify-between text-zinc-600 dark:text-zinc-400"><span>{m.name} ({m.percent}%)</span><span>{inr(m.amount)}</span></div>)}
        <p className="pt-2 text-zinc-500">The full SOW document is attached to the email you received.</p>
      </div>
      {s.status === "signed" ? (
        <p className="card text-emerald-700">✅ Signed by {s.signedName} on {fmtDate(s.signedAt, true)}. Thank you!</p>
      ) : s.status === "declined" ? (
        <p className="card">You declined this SOW. Please contact us if this was a mistake.</p>
      ) : (
        <form action={sign} className="card space-y-3">
          {e && <p className="rounded-lg bg-red-50 p-2 text-sm text-red-700">{e}</p>}
          <label className="label">Type your full name to sign</label>
          <input name="name" className="input text-lg" placeholder="Full name" autoComplete="name" />
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" required className="mt-1" /> I have read the Statement of Work and agree to it on behalf of my organisation.</label>
          <div className="flex gap-2">
            <button name="intent" value="sign" className="btn-primary flex-1">Sign</button>
            <button name="intent" value="decline" formNoValidate className="btn-ghost">Decline</button>
          </div>
        </form>
      )}
    </main>
  );
}
