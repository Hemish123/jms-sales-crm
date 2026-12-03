"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

type Item = { href: string; label: string; icon: string };

export function Nav({ role, name }: { role: string; name: string }) {
  const path = usePathname();
  const items: Item[] = [
    { href: "/", label: "Chat", icon: "💬" },
    { href: "/leads", label: "Leads", icon: "👥" },
    { href: "/follow-ups", label: "Follow-ups", icon: "⏰" },
    { href: "/documents", label: "Docs", icon: "📁" },
    ...(role !== "telesales" ? [{ href: "/invoices", label: "Billing", icon: "🧾" }] : []),
    ...(role === "admin" ? [{ href: "/admin", label: "Admin", icon: "📊" }] : []),
  ];
  const active = (h: string) => (h === "/" ? path === "/" : path.startsWith(h));
  return (
    <>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-56 flex-col border-r border-black/5 bg-white p-4 md:flex dark:border-white/10 dark:bg-zinc-950">
        <div className="mb-6 flex items-center gap-2">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand font-bold text-white">J</div>
          <div>
            <div className="text-sm font-bold">JMS Sales CRM</div>
            <div className="text-xs capitalize text-zinc-500">{name} · {role}</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              className={`rounded-xl px-3 py-2 text-sm font-medium ${active(i.href) ? "bg-brand/10 text-brand" : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"}`}
            >
              <span className="mr-2">{i.icon}</span>
              {i.label}
            </Link>
          ))}
        </nav>
      </aside>
      {/* Mobile bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-black/5 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-white/10 dark:bg-zinc-950/95">
        {items.map((i) => (
          <Link key={i.href} href={i.href} className={`flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] ${active(i.href) ? "text-brand" : "text-zinc-500"}`}>
            <span className="text-lg leading-none">{i.icon}</span>
            {i.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
