import { brand, theme } from '@freight/brand';
import bidiFactory from 'bidi-js';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';

const FONTS = join(dirname(createRequire(__filename).resolve('@freight/brand/package.json')), 'fonts');
const bidi = bidiFactory();
type Weight = 'Light' | 'Regular' | 'Medium' | 'SemiBold';
type Style = { size?: number; weight?: Weight; color?: string; align?: 'start' | 'center' | 'end'; rtl?: boolean; lines?: number };
export type Two = { en: string; ar: string };
export const c = theme.color;
/** Papers are printed, so their sizes are points: a little smaller than on a screen. */
const pt = { tiny: 7.5, small: 8.5, body: 9.5, lead: 12, title: 15, page: 22 };
export { pt };

/** Draws text in both scripts on one PDF. The PDF library cannot mix directions itself, so each line is cut into runs here. */
export class Paper {
  readonly doc: PDFKit.PDFDocument;
  y = 0;
  readonly margin: number;
  constructor(size: [number, number] | 'A4', margin: number, title: string) {
    this.margin = margin;
    this.doc = new PDFDocument({ size, margin: 0, autoFirstPage: false, info: { Title: title, Author: brand.name.en, Creator: brand.name.en } });
    for (const w of ['Light', 'Regular', 'Medium', 'SemiBold']) this.doc.registerFont(w, join(FONTS, `Alexandria-${w}.ttf`));
  }
  get width() { return this.doc.page.width - this.margin * 2; }
  get bottom() { return this.doc.page.height - this.margin; }
  page() { this.doc.addPage(); this.y = this.margin; }

  /** Cuts one line into pieces of one direction, in the order the eye sees them. */
  private runs(text: string, rtl: boolean) {
    const levels = bidi.getEmbeddingLevels(text, rtl ? 'rtl' : 'ltr');
    const parts: { text: string; level: number }[] = [];
    [...text].reduce((i, ch) => {
      const level = levels.levels[i]!, last = parts.at(-1);
      if (last && last.level === level) last.text += ch; else parts.push({ text: ch, level });
      return i + ch.length;
    }, 0);
    for (let l = Math.max(0, ...parts.map((p) => p.level)); l > 0; l--) {
      for (let i = 0; i < parts.length; i++) if (parts[i]!.level >= l) { let j = i; while (j < parts.length && parts[j]!.level >= l) j++; parts.splice(i, j - i, ...parts.slice(i, j).reverse()); i = j; }
    }
    return parts;
  }
  private measure(text: string, rtl: boolean) { return this.runs(text, rtl).reduce((w, r) => w + this.widthOf(r.text), 0); }
  // `features` makes the library shape the whole run at once, which Arabic needs.
  private widthOf(text: string) { return this.doc.widthOfString(text, { features: [] as never }); }

  /** Writes text inside a box and returns its height. */
  text(value: string, x: number, y: number, width: number, s: Style = {}): number {
    const { size = pt.body, weight = 'Regular', color = c.ink, rtl = false, align = 'start', lines = 20 } = s;
    this.doc.font(weight).fontSize(size).fillColor(color);
    const height = size * 1.45, out: string[] = [];
    for (const paragraph of value.split('\n')) {
      let line = '';
      for (const word of paragraph.split(' ')) {
        const next = line ? `${line} ${word}` : word;
        if (line && this.measure(next, rtl) > width) { out.push(line); line = word; } else line = next;
      }
      out.push(line);
    }
    const shown = out.slice(0, lines);
    if (out.length > lines) shown[lines - 1] += '…';
    shown.forEach((line, n) => {
      const w = this.measure(line, rtl), side = align === 'center' ? 'center' : (align === 'start') === rtl ? 'right' : 'left';
      let at = side === 'left' ? x : side === 'right' ? x + width - w : x + (width - w) / 2;
      for (const r of this.runs(line, rtl)) { this.doc.text(r.text, at, y + n * height, { lineBreak: false, features: [] as never }); at += this.widthOf(r.text); }
    });
    return shown.length * height;
  }
  line(y: number, color: string = c.line) { this.doc.moveTo(this.margin, y).lineTo(this.margin + this.width, y).lineWidth(0.6).strokeColor(color).stroke(); }
  /** English on the left, the value in the middle, Arabic on the right. */
  row(label: Two, value: string, o: { weight?: Weight; size?: number; color?: string; rtl?: boolean } = {}) {
    const side = 118, h = Math.max(
      this.text(label.en, this.margin, this.y, side, { size: pt.small, color: c.inkSoft }),
      this.text(value, this.margin + side + 8, this.y - 0.5, this.width - side * 2 - 16, o),
      this.text(label.ar, this.margin + this.width - side, this.y, side, { size: pt.small, color: c.inkSoft, rtl: true }));
    this.y += h + 5;
  }
  heading(t: Two) {
    this.room(60); this.y += 10;
    this.text(t.en, this.margin, this.y, this.width / 2, { size: pt.lead, weight: 'Medium' });
    this.y += this.text(t.ar, this.margin + this.width / 2, this.y, this.width / 2, { size: pt.lead, weight: 'Medium', rtl: true }) + 5;
    this.line(this.y); this.y += 8;
  }
  /** The top of an A4 paper: the brand, the kind of paper and its number. */
  title(kind: Two, number: string, date: string) {
    this.page();
    this.doc.roundedRect(this.margin, this.y, 26, 26, 8).fill(c.accent);
    this.doc.circle(this.margin + 8.5, this.y + 17.5, 3.2).fill(c.onAccent).circle(this.margin + 17.5, this.y + 8.5, 3.2).fill(c.onAccent);
    this.doc.moveTo(this.margin + 8.5, this.y + 17.5).lineTo(this.margin + 17.5, this.y + 8.5).lineWidth(1.6).strokeColor(c.onAccent).stroke();
    this.text(brand.name.en, this.margin + 34, this.y + 3, 200, { size: pt.title, weight: 'SemiBold' });
    this.text(brand.name.ar, this.margin + this.width - 200, this.y + 3, 200, { size: pt.title, weight: 'SemiBold', rtl: true });
    this.y += 44;
    this.text(kind.en, this.margin, this.y, this.width / 2, { size: pt.page, weight: 'Medium' });
    this.y += this.text(kind.ar, this.margin + this.width / 2, this.y, this.width / 2, { size: pt.page, weight: 'Medium', rtl: true });
    this.text(number, this.margin, this.y, this.width / 2, { size: pt.lead });
    this.text(date, this.margin + this.width / 2, this.y, this.width / 2, { size: pt.lead, align: 'end' });
    this.y += 26;
  }
  /** Starts a new page when there is not enough room. */
  room(height: number) { if (this.y + height > this.bottom) this.page(); }
  table(columns: { title: Two; width: number; end?: boolean }[], rows: string[][]) {
    const total = columns.reduce((w, k) => w + k.width, 0), scale = this.width / total;
    const draw = (cells: string[], s: Style) => {
      let x = this.margin, h = 0;
      columns.forEach((k, n) => { h = Math.max(h, this.text(cells[n] ?? '', x, this.y, k.width * scale - 8, { ...s, align: k.end ? 'end' : 'start' })); x += k.width * scale; });
      return h;
    };
    const head = () => { this.y += draw(columns.map((k) => k.title.en), { size: pt.tiny, color: c.inkSoft }); this.y += draw(columns.map((k) => k.title.ar), { size: pt.tiny, color: c.inkSoft }) + 3; this.line(this.y); this.y += 5; };
    this.room(60); head();
    for (const r of rows) {
      if (this.y + 34 > this.bottom) { this.page(); head(); }
      this.y += draw(r, { size: pt.small }) + 4; this.line(this.y - 1); this.y += 4;
    }
  }
  /** Page numbers are written last, when the count is known. */
  finish(): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const parts: Buffer[] = [];
      this.doc.on('data', (p: Buffer) => parts.push(p)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject);
      this.doc.end();
    });
  }
}
