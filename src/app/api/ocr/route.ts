import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth";
import { readBusinessCard } from "@/lib/ai/ocr";
import { newKey, putFile } from "@/lib/storage";

export const maxDuration = 60;
const TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

/** Business-card photo → lead fields. Accepts 1–2 images (front/back). */
export async function POST(req: Request) {
  const actor = await getActor();
  if (!actor) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const form = await req.formData();
  const files = form.getAll("image").filter((f): f is File => f instanceof File && f.size > 0).slice(0, 2);
  if (!files.length) return NextResponse.json({ error: "No image" }, { status: 400 });
  const images = [];
  let cardImageKey: string | undefined;
  for (const f of files) {
    if (!TYPES.includes(f.type as (typeof TYPES)[number])) return NextResponse.json({ error: "Use a JPG, PNG or WebP photo." }, { status: 400 });
    if (f.size > 8 * 1024 * 1024) return NextResponse.json({ error: "Photo is larger than 8 MB." }, { status: 400 });
    const buf = Buffer.from(await f.arrayBuffer());
    cardImageKey ??= await putFile(newKey("cards", f.name || "card.jpg"), buf, f.type);
    images.push({ data: buf.toString("base64"), mediaType: f.type as (typeof TYPES)[number] });
  }
  try {
    const card = await readBusinessCard(images);
    return NextResponse.json({ card, cardImageKey });
  } catch (e) {
    console.error("ocr error", e);
    return NextResponse.json({ error: "Couldn't read the card. Try a sharper photo or type the details." }, { status: 500 });
  }
}
