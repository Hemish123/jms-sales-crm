import type { CompanySettings, Customer, Invoice } from "../db/schema";
import { GST_STATES, amountInWords, formatINR } from "../gst";
import { PdfWriter } from "./writer";

/** GST-compliant tax invoice (Rule 46 fields: supplier/recipient GSTIN, place of supply, SAC, tax split). */
export async function renderInvoicePdf(inv: Invoice, customer: Customer, company: CompanySettings): Promise<Buffer> {
  const w = await PdfWriter.create();
  const right = w.width - w.margin;

  w.text("TAX INVOICE", { size: 16, bold: true });
  w.text(company.name, { size: 12, bold: true });
  w.text(company.address || "", { size: 9 });
  w.text(`GSTIN: ${company.gstin || "-"}   State: ${company.state} (${company.stateCode})`, { size: 9 });
  if (company.email) w.text(`${company.email}${company.phone ? "  |  " + company.phone : ""}`, { size: 9 });
  w.line();

  const top = w.y;
  w.text("Bill to", { size: 9, bold: true });
  w.text(customer.name, { size: 10, bold: true, maxWidth: 280 });
  w.text(customer.billingAddress ?? "", { size: 9, maxWidth: 280 });
  w.text(`GSTIN: ${customer.gstin || "Unregistered"}`, { size: 9 });
  const pos = inv.placeOfSupply ?? "";
  w.text(`Place of supply: ${GST_STATES[pos] ?? pos} (${pos})`, { size: 9 });
  const leftBottom = w.y;

  w.y = top;
  w.at("Invoice no:", 360, 9, true);
  w.at(inv.number, right, 9, false, "right");
  w.y -= 13;
  w.at("Invoice date:", 360, 9, true);
  w.at(inv.issueDate, right, 9, false, "right");
  w.y -= 13;
  if (inv.dueDate) {
    w.at("Due date:", 360, 9, true);
    w.at(inv.dueDate, right, 9, false, "right");
    w.y -= 13;
  }
  w.y = Math.min(w.y, leftBottom);
  w.line();

  // Items table
  const cols = { sr: w.margin, desc: w.margin + 24, sac: 330, qty: 395, rate: 470, amt: right };
  w.at("#", cols.sr, 9, true);
  w.at("Description", cols.desc, 9, true);
  w.at("SAC", cols.sac, 9, true);
  w.at("Qty", cols.qty, 9, true, "right");
  w.at("Rate", cols.rate, 9, true, "right");
  w.at("Amount", cols.amt, 9, true, "right");
  w.y -= 14;
  inv.items.forEach((it, i) => {
    const descLines = w.wrap(it.description, 9, cols.sac - cols.desc - 8);
    w.ensure(descLines.length * 12 + 4);
    w.at(String(i + 1), cols.sr, 9);
    w.at(it.sac, cols.sac, 9);
    w.at(String(it.qty), cols.qty, 9, false, "right");
    w.at(formatINR(it.rate).replace("Rs. ", ""), cols.rate, 9, false, "right");
    w.at(formatINR(it.qty * it.rate).replace("Rs. ", ""), cols.amt, 9, false, "right");
    for (const l of descLines) {
      w.at(l, cols.desc, 9);
      w.y -= 12;
    }
    w.y -= 2;
  });
  w.line(4);

  const row = (label: string, value: number, bold = false) => {
    w.ensure(14);
    w.at(label, 360, 9, bold);
    w.at(formatINR(value), right, 9, bold, "right");
    w.y -= 13;
  };
  row("Taxable value", inv.subtotal);
  if (inv.igst > 0) row(`IGST @ ${inv.gstRate}%`, inv.igst);
  else {
    row(`CGST @ ${inv.gstRate / 2}%`, inv.cgst);
    row(`SGST @ ${inv.gstRate / 2}%`, inv.sgst);
  }
  row("Total", inv.total, true);
  w.y -= 4;
  w.text(`Amount in words: ${amountInWords(inv.total)}`, { size: 9, bold: true });
  w.line();

  if (company.bankAccount) {
    w.text("Bank details", { size: 9, bold: true });
    w.text(
      `${company.bankName ?? ""}  |  A/c ${company.bankAccount}  |  IFSC ${company.bankIfsc ?? ""}${company.bankBranch ? "  |  " + company.bankBranch : ""}`,
      { size: 9 },
    );
  }
  if (company.invoiceTerms) {
    w.y -= 4;
    w.text("Terms", { size: 9, bold: true });
    w.text(company.invoiceTerms, { size: 8 });
  }
  w.y -= 20;
  w.text(`For ${company.name}`, { size: 9, bold: true });
  w.y -= 24;
  w.text("Authorised signatory", { size: 9 });
  w.text("This is a computer-generated invoice.", { size: 7, color: [0.5, 0.5, 0.55] });
  return w.save();
}
