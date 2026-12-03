"use client";
import { useRef, useState } from "react";

export type CardFields = {
  contactName: string;
  designation: string;
  companyName: string;
  email: string;
  phone: string;
  website: string;
  city: string;
  address: string;
  gstin: string;
};

/** Opens the phone camera, sends the photo to the AI reader, returns the fields. */
export function CardScanButton({
  onResult,
  compact,
}: {
  onResult: (card: CardFields, imageKey?: string) => void;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handle(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    const fd = new FormData();
    for (const f of Array.from(files).slice(0, 2)) fd.append("image", await downscale(f));
    try {
      const res = await fetch("/api/ocr", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      onResult(j.card, j.cardImageKey);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <>
      <input ref={input} type="file" accept="image/*" capture="environment" multiple hidden onChange={(e) => handle(e.target.files)} />
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label="Scan business card"
        className={compact ? "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-zinc-100 text-lg dark:bg-zinc-800" : "btn-ghost"}
      >
        {busy ? "⏳" : "📷"}
        {!compact && (busy ? " Reading card…" : " Scan business card")}
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </>
  );
}

/** Shrink large phone photos to ~1600px JPEG before upload. */
async function downscale(file: File): Promise<File> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85));
    return blob ? new File([blob], "card.jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
