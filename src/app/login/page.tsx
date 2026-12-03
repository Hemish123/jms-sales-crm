import { redirect } from "next/navigation";
import { getActor, signIn, enabledProviders } from "@/lib/auth";

const ERRORS: Record<string, string> = {
  NotInvited: "Your account hasn't been added yet. Ask your admin to add your email on the Users page.",
  AccessDenied: "Your account hasn't been added yet. Ask your admin to add your email on the Users page.",
  CredentialsSignin: "That email isn't registered.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await getActor()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 px-6">
      <div>
        <div className="mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-brand text-lg font-bold text-white">J</div>
        <h1 className="text-2xl font-bold">JMS Sales CRM</h1>
        <p className="text-sm text-zinc-500">Sign in with your work account.</p>
      </div>
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{ERRORS[error] ?? "Sign-in failed. Please try again."}</p>}
      <div className="flex flex-col gap-3">
        {enabledProviders.microsoft && (
          <form action={async () => { "use server"; await signIn("microsoft-entra-id", { redirectTo: "/" }); }}>
            <button className="btn-ghost w-full py-3">Continue with Microsoft</button>
          </form>
        )}
        {enabledProviders.google && (
          <form action={async () => { "use server"; await signIn("google", { redirectTo: "/" }); }}>
            <button className="btn-ghost w-full py-3">Continue with Google</button>
          </form>
        )}
        {enabledProviders.dev && (
          <form
            className="card flex flex-col gap-2"
            action={async (f: FormData) => { "use server"; await signIn("dev", { email: f.get("email"), redirectTo: "/" }); }}
          >
            <label className="label">Developer login (local only)</label>
            <input name="email" type="email" required className="input" placeholder="you@jmstech.co" />
            <button className="btn-primary">Sign in</button>
          </form>
        )}
        {!enabledProviders.microsoft && !enabledProviders.google && !enabledProviders.dev && (
          <p className="text-sm text-zinc-500">No sign-in method is configured. See README → Authentication.</p>
        )}
      </div>
    </main>
  );
}
