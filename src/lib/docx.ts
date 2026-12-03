import "server-only";
import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

/**
 * Fills a .docx template uploaded to the document repository.
 * Placeholders use double braces, e.g. {{client_name}}, {{amount}}, and loops {{#items}}…{{/items}}.
 * See README → "Writing proposal / SOW templates" for the full list.
 */
export function fillDocxTemplate(template: Buffer, data: Record<string, unknown>): Buffer {
  const zip = new PizZip(template);
  const doc = new Docxtemplater(zip, {
    paragraphLoop: true,
    linebreaks: true,
    delimiters: { start: "{{", end: "}}" },
    nullGetter: () => "",
  });
  doc.render(data);
  return doc.getZip().generate({ type: "nodebuffer", compression: "DEFLATE" }) as Buffer;
}

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
