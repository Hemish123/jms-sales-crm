import { STAGE_LABEL, type Stage } from "@/lib/services/leads";

const STAGE_COLOR: Record<Stage, string> = {
  new: "bg-sky-100 text-sky-800",
  contacted: "bg-indigo-100 text-indigo-800",
  follow_up: "bg-violet-100 text-violet-800",
  qualified: "bg-teal-100 text-teal-800",
  proposal_sent: "bg-amber-100 text-amber-800",
  commercial_sent: "bg-orange-100 text-orange-800",
  negotiation: "bg-fuchsia-100 text-fuchsia-800",
  won: "bg-emerald-100 text-emerald-800",
  lost: "bg-zinc-200 text-zinc-700",
};

export function StageBadge({ stage }: { stage: Stage }) {
  return <span className={`chip ${STAGE_COLOR[stage]}`}>{STAGE_LABEL[stage]}</span>;
}

export function TempBadge({ t }: { t: "cold" | "warm" | "hot" }) {
  const c = t === "hot" ? "bg-red-100 text-red-700" : t === "warm" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-700";
  const icon = t === "hot" ? "🔥" : t === "warm" ? "☀️" : "❄️";
  return <span className={`chip ${c}`}>{icon} {t}</span>;
}

export function StatusBadge({ s }: { s: string }) {
  const c =
    s === "paid" || s === "signed" || s === "sent"
      ? "bg-emerald-100 text-emerald-800"
      : s === "partially_paid" || s === "invoiced"
        ? "bg-amber-100 text-amber-800"
        : s === "cancelled" || s === "declined"
          ? "bg-zinc-200 text-zinc-600"
          : "bg-sky-100 text-sky-800";
  return <span className={`chip ${c}`}>{s.replace("_", " ")}</span>;
}

export const fmtDate = (d: Date | string | null | undefined, withTime = false) =>
  d
    ? new Date(d).toLocaleString("en-IN", {
        timeZone: process.env.NEXT_PUBLIC_TIMEZONE ?? "Asia/Kolkata",
        day: "2-digit",
        month: "short",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : { year: "numeric" }),
      })
    : "-";

export const inr = (n: number | null | undefined) =>
  n == null ? "-" : "₹" + n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
