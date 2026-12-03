import Link from "next/link";
import { redirect } from "next/navigation";
import { requireActor } from "@/lib/auth";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActor();
  if (actor.role !== "admin") redirect("/");
  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Link href="/admin" className="btn-ghost px-3 py-1.5 text-xs">📊 Dashboard</Link>
        <Link href="/admin/users" className="btn-ghost px-3 py-1.5 text-xs">👤 Users</Link>
        <Link href="/admin/settings" className="btn-ghost px-3 py-1.5 text-xs">⚙️ Company & GST</Link>
      </div>
      {children}
    </div>
  );
}
