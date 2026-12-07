import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth";
import { getFile } from "@/lib/storage";
import { getDocument } from "@/lib/services/documents";
import { getProposal } from "@/lib/services/proposals";
import { getInvoice, getSow, renderSignatureCertificate } from "@/lib/services/billing";
import { DOCX_MIME } from "@/lib/docx";

const mimeFor = (name: string) => (name.endsWith(".pdf") ? "application/pdf" : name.endsWith(".docx") ? DOCX_MIME : "application/octet-stream");

/** Authenticated downloads. Every lookup re-checks the user's access to the underlying lead. */
export async function GET(_: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const actor = await getActor();
  if (!actor) return new NextResponse("Not signed in", { status: 401 });
  const { kind, id } = await params;
  try {
    let data: Buffer;
    let name: string;
    let type: string;
    switch (kind) {
      case "document": {
        const d = await getDocument(id);
        if (!d) throw new Error("not found");
        [data, name, type] = [await getFile(d.fileKey), d.fileName, d.mimeType];
        break;
      }
      case "proposal": {
        const p = await getProposal(actor, id);
        if (!p.generatedFileKey) throw new Error("no file");
        name = p.generatedFileName ?? "proposal";
        [data, type] = [await getFile(p.generatedFileKey), mimeFor(name)];
        break;
      }
      case "sow": {
        const s = await getSow(actor, id);
        if (!s.fileKey) throw new Error("no file");
        name = s.fileName ?? "sow";
        [data, type] = [await getFile(s.fileKey), mimeFor(name)];
        break;
      }
      case "sow-cert": {
        const s = await getSow(actor, id);
        [data, name, type] = [await renderSignatureCertificate(s.id), `Signature certificate - ${s.title}.pdf`, "application/pdf"];
        break;
      }
      case "invoice": {
        const inv = await getInvoice(actor, id);
        if (!inv.fileKey) throw new Error("no file");
        [data, name, type] = [await getFile(inv.fileKey), `${inv.number.replace(/\//g, "-")}.pdf`, "application/pdf"];
        break;
      }
      default:
        return new NextResponse("Not found", { status: 404 });
    }
    return new NextResponse(new Uint8Array(data), {
      headers: {
        "Content-Type": type,
        "Content-Disposition": `inline; filename="${encodeURIComponent(name)}"; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "private, max-age=0",
      },
    });
  } catch (err) {
    console.error("file download error", { kind, id }, err);
    return new NextResponse("Not found", { status: 404 });
  }
}
