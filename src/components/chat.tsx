"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { UiAction } from "@/lib/db/schema";
import { VoiceButton } from "./voice";
import { CardScanButton, type CardFields } from "./card-scan";

type Bubble = { id: string; role: "user" | "assistant"; text: string; ui: UiAction[] };

const SUGGESTIONS = [
  "Add a new lead",
  "What are my follow-ups today?",
  "Show my hot leads",
  "Send proposal to …",
  "Which invoices are overdue?",
];

function actionHref(a: UiAction) {
  switch (a.type) {
    case "lead": return `/leads/${a.leadId}`;
    case "proposal_draft": return `/proposals/${a.proposalId}`;
    case "sow_draft": return `/sows/${a.sowId}`;
    case "invoice_draft": return `/invoices/${a.invoiceId}`;
  }
}
function actionTitle(a: UiAction) {
  return { lead: "Lead", proposal_draft: "Review & send proposal", sow_draft: "Review SOW & send for signature", invoice_draft: "Review & send invoice" }[a.type];
}

/** Renders **bold** and line breaks without pulling in a markdown library. */
function RichText({ text }: { text: string }) {
  return (
    <>
      {text.split("\n").map((line, i) => (
        <span key={i} className="block min-h-[1em]">
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) =>
            part.startsWith("**") && part.endsWith("**") ? <strong key={j}>{part.slice(2, -2)}</strong> : part,
          )}
        </span>
      ))}
    </>
  );
}

export function ChatView({ initialThreadId, initialBubbles, userName }: { initialThreadId?: string; initialBubbles: Bubble[]; userName: string }) {
  const [threadId, setThreadId] = useState(initialThreadId);
  const [bubbles, setBubbles] = useState<Bubble[]>(initialBubbles);
  const [text, setText] = useState("");
  const [source, setSource] = useState<"chat" | "voice">("chat");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth" });
  }, [bubbles, busy]);

  async function send(msg = text, src = source) {
    const t = msg.trim();
    if (!t || busy) return;
    setBubbles((b) => [...b, { id: crypto.randomUUID(), role: "user", text: t, ui: [] }]);
    setText("");
    setSource("chat");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId, text: t, source: src }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setThreadId(j.threadId);
      if (!threadId) window.history.replaceState(null, "", `/?t=${j.threadId}`);
      setBubbles((b) => [...b, { id: crypto.randomUUID(), role: "assistant", text: j.text, ui: j.ui ?? [] }]);
    } catch (e) {
      setBubbles((b) => [...b, { id: crypto.randomUUID(), role: "assistant", text: `⚠️ ${e instanceof Error ? e.message : "Error"}`, ui: [] }]);
    } finally {
      setBusy(false);
    }
  }

  const onVoiceText = useCallback((t: string) => {
    setText(t);
    setSource("voice");
  }, []);

  function onCard(c: CardFields) {
    const lines = [
      "Add this lead from a business card (source: card_scan):",
      c.contactName && `Name: ${c.contactName}`,
      c.designation && `Designation: ${c.designation}`,
      c.companyName && `Company: ${c.companyName}`,
      c.email && `Email: ${c.email}`,
      c.phone && `Phone: ${c.phone}`,
      c.website && `Website: ${c.website}`,
      c.city && `City: ${c.city}`,
      "Notes: ",
    ].filter(Boolean);
    setText(lines.join("\n"));
  }

  return (
    <div className="flex h-[calc(100dvh-7rem)] flex-col md:h-[calc(100dvh-4rem)]">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="h1">Hi {userName.split(" ")[0]} 👋</h1>
        <a href="/?new=1" className="btn-ghost px-3 py-1.5 text-xs">+ New chat</a>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto pb-4">
        {bubbles.length === 0 && (
          <div className="card text-sm text-zinc-600 dark:text-zinc-300">
            <p className="mb-2 font-medium">Run your sales from here. Type, speak 🎤 or snap a business card 📷.</p>
            <p className="mb-3 text-zinc-500">e.g. “Add Priya Shah from Acme Retail, 98200 12345, wants a Shopify store, call her Friday 11am”</p>
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => (s.endsWith("…") ? setText(s.replace("…", "")) : send(s, "chat"))} className="chip bg-brand/10 py-1.5 text-brand">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {bubbles.map((b) => (
          <div key={b.id} className={`flex ${b.role === "user" ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-[15px] leading-relaxed ${b.role === "user" ? "bg-brand text-white" : "bg-white shadow-sm ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10"}`}>
              <RichText text={b.text} />
              {b.ui.length > 0 && (
                <div className="mt-2 flex flex-col gap-2">
                  {b.ui.map((a, i) => (
                    <Link key={i} href={actionHref(a)} className="rounded-xl border border-brand/30 bg-brand/5 px-3 py-2 text-sm">
                      <div className="text-xs font-semibold text-brand">{actionTitle(a)} →</div>
                      <div className="truncate">{a.label}</div>
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="w-fit animate-pulse rounded-2xl bg-white px-4 py-2.5 text-sm text-zinc-500 shadow-sm dark:bg-zinc-900">Thinking…</div>}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className="flex items-end gap-2 rounded-3xl bg-white p-2 shadow-sm ring-1 ring-black/5 dark:bg-zinc-900 dark:ring-white/10"
      >
        <CardScanButton compact onResult={onCard} />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(min-width: 768px)").matches) {
              e.preventDefault();
              send();
            }
          }}
          rows={text.split("\n").length > 1 ? Math.min(6, text.split("\n").length) : 1}
          placeholder="Message the CRM…"
          className="max-h-40 flex-1 resize-none bg-transparent px-2 py-2.5 text-[15px] outline-none"
        />
        <VoiceButton onText={onVoiceText} />
        <button type="submit" disabled={busy || !text.trim()} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-40" aria-label="Send">
          ➤
        </button>
      </form>
    </div>
  );
}
