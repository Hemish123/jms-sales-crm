import "server-only";
import { and, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { db } from "../db";
import { documents } from "../db/schema";
import { CAN, assert, type Actor } from "../permissions";
import { getFile, newKey, putFile } from "../storage";

export const DOC_CATEGORIES = ["deck", "case_study", "brochure", "template_commercial", "template_sow", "other"] as const;
export type DocCategory = (typeof DOC_CATEGORIES)[number];
export const DOC_CATEGORY_LABEL: Record<DocCategory, string> = {
  deck: "Sales deck",
  case_study: "Case study",
  brochure: "Brochure",
  template_commercial: "Commercial proposal template",
  template_sow: "SOW template",
  other: "Other",
};

const MAX_BYTES = 15 * 1024 * 1024;

export async function uploadDocument(
  actor: Actor,
  input: { title: string; description?: string; category: DocCategory; fileName: string; mimeType: string; data: Buffer },
) {
  assert(CAN.uploadDocuments(actor), "Only admins and salespeople can upload documents.");
  if (input.data.length > MAX_BYTES) throw new Error("File is larger than 15 MB.");
  if (input.category.startsWith("template_") && !input.fileName.toLowerCase().endsWith(".docx"))
    throw new Error("Templates must be .docx files with {{placeholders}}.");
  const key = await putFile(newKey("documents", input.fileName), input.data, input.mimeType);
  const [doc] = await db
    .insert(documents)
    .values({
      title: input.title.trim() || input.fileName,
      description: input.description?.trim() || null,
      category: input.category,
      fileKey: key,
      fileName: input.fileName,
      mimeType: input.mimeType || "application/octet-stream",
      size: input.data.length,
      uploadedById: actor.id,
    })
    .returning();
  return doc;
}

export async function listDocuments(f: { category?: DocCategory; q?: string } = {}) {
  const conds: SQL[] = [];
  if (f.category) conds.push(eq(documents.category, f.category));
  if (f.q) conds.push(or(ilike(documents.title, `%${f.q}%`), ilike(documents.description, `%${f.q}%`))!);
  return db
    .select()
    .from(documents)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(desc(documents.createdAt))
    .limit(300);
}

export async function getDocumentsByIds(ids: string[]) {
  if (!ids.length) return [];
  return db.select().from(documents).where(inArray(documents.id, ids));
}

export async function getDocument(id: string) {
  const [d] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
  return d ?? null;
}

export async function deleteDocument(actor: Actor, id: string) {
  assert(actor.role === "admin", "Only admins can delete documents.");
  await db.delete(documents).where(eq(documents.id, id));
}

export async function readDocumentFile(id: string) {
  const d = await getDocument(id);
  if (!d) throw new Error("Document not found");
  return { doc: d, data: await getFile(d.fileKey) };
}
