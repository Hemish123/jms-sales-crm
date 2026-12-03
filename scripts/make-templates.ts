/**
 * Builds the two sample .docx templates in ./templates. Open them in Word, restyle with your
 * letterhead and wording, keep the {{placeholders}}, then upload in Documents.
 */
import PizZip from "pizzip";
import { writeFileSync } from "fs";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const p = (text: string, opts: { bold?: boolean; size?: number } = {}) =>
  `<w:p><w:r><w:rPr>${opts.bold ? "<w:b/>" : ""}${opts.size ? `<w:sz w:val="${opts.size}"/>` : ""}</w:rPr><w:t xml:space="preserve">${esc(text)}</w:t></w:r></w:p>`;

function docx(paragraphs: string[]) {
  const zip = new PizZip();
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs.join("")}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1200" w:right="1200" w:bottom="1200" w:left="1200"/></w:sectPr></w:body></w:document>`);
  return zip.generate({ type: "nodebuffer" });
}

const commercial = docx([
  p("{{our_company}}", { bold: true, size: 36 }),
  p("COMMERCIAL PROPOSAL", { bold: true, size: 28 }),
  p("Proposal no: {{proposal_no}}        Date: {{date}}"),
  p(""),
  p("To: {{contact_name}}, {{designation}}"),
  p("{{client_name}}, {{city}}"),
  p(""),
  p("Subject: Commercial proposal for {{requirement}}", { bold: true }),
  p(""),
  p("Dear {{contact_name}},"),
  p("Thank you for the opportunity. Please find our commercials below."),
  p(""),
  p("Commercials", { bold: true, size: 26 }),
  p("{{#items}}"),
  p("{{sr}}. {{description}} — {{amount}}"),
  p("{{/items}}"),
  p(""),
  p("Total (excl. GST): {{amount}}"),
  p("GST @ {{gst_rate}}%: {{gst_amount}}"),
  p("Grand total: {{total_amount}}", { bold: true }),
  p("({{amount_words}})"),
  p(""),
  p("Validity: {{validity}}"),
  p("Notes: {{notes}}"),
  p(""),
  p("Regards,"),
  p("{{our_company}}  |  GSTIN {{our_gstin}}"),
]);

const sow = docx([
  p("{{title}}", { bold: true, size: 32 }),
  p("Between {{our_company}} and {{client_name}}        Date: {{date}}"),
  p(""),
  p("1. Scope of work", { bold: true, size: 26 }),
  p("{{scope}}"),
  p(""),
  p("2. Commercials", { bold: true, size: 26 }),
  p("Total contract value: {{total_amount}} ({{amount_words}}) plus applicable GST."),
  p(""),
  p("3. Payment milestones", { bold: true, size: 26 }),
  p("{{#milestones}}"),
  p("{{sr}}. {{name}} — {{percent}}% — {{amount}} — due {{due_date}}"),
  p("{{/milestones}}"),
  p(""),
  p("4. Acceptance", { bold: true, size: 26 }),
  p("This SOW is accepted electronically by the client's authorised signatory via the signing link."),
]);

writeFileSync("templates/Commercial-Proposal-Template.docx", commercial);
writeFileSync("templates/SOW-Template.docx", sow);
console.log("Wrote templates/Commercial-Proposal-Template.docx and templates/SOW-Template.docx");
