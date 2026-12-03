import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

/** Tiny flowing-layout helper over pdf-lib (A4, standard fonts, WinAnsi text). */
export class PdfWriter {
  doc!: PDFDocument;
  page!: PDFPage;
  font!: PDFFont;
  bold!: PDFFont;
  y = 0;
  readonly margin = 48;
  readonly width = 595.28;
  readonly height = 841.89;

  static async create() {
    const w = new PdfWriter();
    w.doc = await PDFDocument.create();
    w.font = await w.doc.embedFont(StandardFonts.Helvetica);
    w.bold = await w.doc.embedFont(StandardFonts.HelveticaBold);
    w.newPage();
    return w;
  }

  get contentWidth() {
    return this.width - this.margin * 2;
  }

  newPage() {
    this.page = this.doc.addPage([this.width, this.height]);
    this.y = this.height - this.margin;
  }

  ensure(space: number) {
    if (this.y - space < this.margin) this.newPage();
  }

  /** Strip characters the standard fonts cannot encode. */
  clean(s: string) {
    return s
      .replace(/₹/g, "Rs.")
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[–—]/g, "-")
      .replace(/•/g, "-")
      .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "");
  }

  wrap(text: string, size: number, maxWidth: number, font = this.font): string[] {
    const out: string[] = [];
    for (const para of this.clean(text).split("\n")) {
      const words = para.split(/\s+/);
      let line = "";
      for (const word of words) {
        const test = line ? line + " " + word : word;
        if (font.widthOfTextAtSize(test, size) > maxWidth && line) {
          out.push(line);
          line = word;
        } else line = test;
      }
      out.push(line);
    }
    return out;
  }

  text(text: string, opts: { size?: number; bold?: boolean; x?: number; maxWidth?: number; color?: [number, number, number]; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : this.font;
    const x = opts.x ?? this.margin;
    const lines = this.wrap(text, size, opts.maxWidth ?? this.contentWidth - (x - this.margin), font);
    for (const l of lines) {
      this.ensure(size + 4);
      this.page.drawText(l, { x, y: this.y - size, size, font, color: rgb(...(opts.color ?? [0.1, 0.1, 0.12])) });
      this.y -= size + 4;
    }
    this.y -= opts.gap ?? 2;
  }

  /** Text at a fixed position on the current line, without moving the cursor. */
  at(text: string, x: number, size = 10, bold = false, align: "left" | "right" = "left") {
    const font = bold ? this.bold : this.font;
    const t = this.clean(text);
    const w = font.widthOfTextAtSize(t, size);
    this.page.drawText(t, { x: align === "right" ? x - w : x, y: this.y - size, size, font, color: rgb(0.1, 0.1, 0.12) });
  }

  line(gap = 8) {
    this.ensure(gap * 2);
    this.y -= gap;
    this.page.drawLine({
      start: { x: this.margin, y: this.y },
      end: { x: this.width - this.margin, y: this.y },
      thickness: 0.6,
      color: rgb(0.8, 0.8, 0.85),
    });
    this.y -= gap;
  }

  /** Renders lightweight markdown: #/## headings, - bullets, paragraphs. */
  markdown(md: string) {
    for (const raw of md.split("\n")) {
      const l = raw.trimEnd();
      if (!l.trim()) {
        this.y -= 6;
        continue;
      }
      const plain = l.replace(/\*\*(.+?)\*\*/g, "$1");
      if (plain.startsWith("## ")) this.text(plain.slice(3), { size: 13, bold: true, gap: 4 });
      else if (plain.startsWith("# ")) this.text(plain.slice(2), { size: 16, bold: true, gap: 6 });
      else if (/^\s*[-*] /.test(plain)) this.text("-  " + plain.replace(/^\s*[-*] /, ""), { x: this.margin + 10 });
      else this.text(plain);
    }
  }

  async save(): Promise<Buffer> {
    return Buffer.from(await this.doc.save());
  }
}
