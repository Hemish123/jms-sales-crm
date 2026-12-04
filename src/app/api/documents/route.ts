import { BadRequestError, handleApi, requireApiActor } from "@/lib/api-helpers";
import * as docsSvc from "@/lib/services/documents";

export async function GET(req: Request) {
  return handleApi(async () => {
    await requireApiActor();
    const url = new URL(req.url);
    const cat = url.searchParams.get("category") as docsSvc.DocCategory | null;
    const documents = await docsSvc.listDocuments({
      category: cat && docsSvc.DOC_CATEGORIES.includes(cat) ? cat : undefined,
      q: url.searchParams.get("q") ?? undefined,
    });
    return { documents };
  });
}

export async function POST(req: Request) {
  return handleApi(async () => {
    const actor = await requireApiActor();
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new BadRequestError("Choose a file");
    const cat = String(form.get("category") ?? "deck") as docsSvc.DocCategory;
    if (!docsSvc.DOC_CATEGORIES.includes(cat)) throw new BadRequestError("Invalid document category.");
    const title = String(form.get("title") ?? "").trim() || file.name;
    const desc = String(form.get("description") ?? "").trim() || undefined;
    const document = await docsSvc.uploadDocument(actor, {
      title,
      description: desc,
      category: cat,
      fileName: file.name,
      mimeType: file.type,
      data: Buffer.from(await file.arrayBuffer()),
    });
    return { document };
  }, 201);
}

