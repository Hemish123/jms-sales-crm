import { requireActor } from "@/lib/auth";
import { Nav } from "@/components/nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  return (
    <div className="md:pl-56">
      <Nav role={actor.role} name={actor.name ?? actor.email} />
      <main className="mx-auto max-w-5xl px-4 pb-24 pt-4 md:pb-8 md:pt-8">{children}</main>
    </div>
  );
}
