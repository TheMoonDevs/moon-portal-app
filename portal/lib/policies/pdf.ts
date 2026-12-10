import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, type PDFFont, type PDFPage, rgb } from 'pdf-lib';

import { NOTO_SANS_BOLD, NOTO_SANS_REGULAR } from '@/lib/agreements/pdfFonts';

import {
  holidaysByYear,
  type LeavePolicy,
  longDate,
  weekdayName,
} from './leave';
import type { PrinciplesDoc } from './principles';

/*
 * The policies as A4 PDFs, made on the server so the file is the same from
 * the web, the app or a shared link. Plain and readable: no company name or
 * logo (the defaults are every company's), the date it last changed, and
 * page numbers.
 */

const A4 = { w: 595.28, h: 841.89 };
const MX = 60;
const TOP = 70;
const BOTTOM = 64;
const WIDTH = A4.w - MX * 2;
const INK = rgb(0.09, 0.09, 0.1);
const MUTED = rgb(0.42, 0.42, 0.45);
const RULE = rgb(0.86, 0.86, 0.88);
const ACCENT = rgb(0.85, 0.27, 0.36);
const FILL = rgb(0.965, 0.96, 0.975);

type Block =
  | { t: 'h1'; text: string }
  | { t: 'meta'; text: string }
  | { t: 'h2'; text: string }
  | { t: 'h3'; text: string }
  | { t: 'p'; text: string; muted?: boolean }
  | { t: 'box'; label: string; text: string }
  | { t: 'bullets'; items: string[] }
  | { t: 'numbered'; items: { title: string; body: string }[] }
  | { t: 'table'; head: string[]; rows: string[][]; widths: number[] }
  | { t: 'space'; h: number };

function wrap(font: PDFFont, text: string, size: number, max: number) {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > max) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

async function render(title: string, blocks: Block[]) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(
    Buffer.from(NOTO_SANS_REGULAR, 'base64'),
    { subset: true },
  );
  const bold = await doc.embedFont(Buffer.from(NOTO_SANS_BOLD, 'base64'), {
    subset: true,
  });
  doc.setTitle(title);
  doc.setCreator('Portal');
  doc.setProducer('Portal policies');

  let page: PDFPage = doc.addPage([A4.w, A4.h]);
  let y = A4.h - TOP;
  const room = (h: number) => {
    if (y - h < BOTTOM) {
      page = doc.addPage([A4.w, A4.h]);
      y = A4.h - TOP;
    }
  };
  const lines = (
    text: string,
    o: {
      font?: PDFFont;
      size?: number;
      x?: number;
      max?: number;
      color?: ReturnType<typeof rgb>;
      lead?: number;
    } = {},
  ) => {
    const font = o.font ?? regular;
    const size = o.size ?? 10.5;
    const lead = o.lead ?? size * 1.5;
    const x = o.x ?? MX;
    for (const l of wrap(font, text, size, o.max ?? WIDTH)) {
      room(lead);
      page.drawText(l, { x, y: y - size, size, font, color: o.color ?? INK });
      y -= lead;
    }
  };

  for (const b of blocks) {
    switch (b.t) {
      case 'h1':
        lines(b.text, { font: bold, size: 24, lead: 30 });
        break;
      case 'meta':
        y -= 2;
        lines(b.text, { size: 9.5, color: MUTED });
        y -= 8;
        room(10);
        page.drawLine({
          start: { x: MX, y },
          end: { x: A4.w - MX, y },
          thickness: 0.8,
          color: RULE,
        });
        y -= 18;
        break;
      case 'h2':
        room(48);
        y -= 12;
        lines(b.text, { font: bold, size: 14.5, lead: 20 });
        y -= 4;
        break;
      case 'h3':
        room(40);
        y -= 8;
        lines(b.text, { font: bold, size: 11.5, lead: 16 });
        break;
      case 'p':
        lines(b.text, { color: b.muted ? MUTED : INK });
        y -= 6;
        break;
      case 'box': {
        const size = 10.5;
        const body = wrap(regular, b.text, size, WIDTH - 28);
        const h = 18 + 14 + body.length * size * 1.5 + 10;
        room(h);
        page.drawRectangle({
          x: MX,
          y: y - h,
          width: WIDTH,
          height: h,
          color: FILL,
        });
        page.drawRectangle({
          x: MX,
          y: y - h,
          width: 3,
          height: h,
          color: ACCENT,
        });
        y -= 14;
        page.drawText(b.label.toUpperCase(), {
          x: MX + 14,
          y: y - 8,
          size: 8,
          font: bold,
          color: ACCENT,
        });
        y -= 16;
        for (const l of body) {
          page.drawText(l, {
            x: MX + 14,
            y: y - size,
            size,
            font: regular,
            color: INK,
          });
          y -= size * 1.5;
        }
        y -= 20;
        break;
      }
      case 'bullets':
        for (const item of b.items) {
          const first = y;
          lines(item, { x: MX + 14, max: WIDTH - 14 });
          page.drawCircle({
            x: MX + 4,
            y: first - 6.5,
            size: 1.7,
            color: ACCENT,
          });
        }
        y -= 4;
        break;
      case 'numbered':
        b.items.forEach((item, i) => {
          room(36);
          const top = y;
          lines(item.title, { font: bold, x: MX + 22, max: WIDTH - 22 });
          page.drawText(`${i + 1}.`, {
            x: MX,
            y: top - 10.5,
            size: 10.5,
            font: bold,
            color: ACCENT,
          });
          lines(item.body, {
            x: MX + 22,
            max: WIDTH - 22,
            color: rgb(0.2, 0.2, 0.22),
          });
          y -= 6;
        });
        break;
      case 'table': {
        const size = 10;
        const rowH = 20;
        const drawRow = (cells: string[], head: boolean) => {
          room(rowH);
          let x = MX;
          cells.forEach((c, i) => {
            page.drawText(c, {
              x: x + 2,
              y: y - 13,
              size: head ? 8.5 : size,
              font: head ? bold : regular,
              color: head ? MUTED : INK,
            });
            x += b.widths[i];
          });
          y -= rowH;
          page.drawLine({
            start: { x: MX, y: y + 3 },
            end: { x: A4.w - MX, y: y + 3 },
            thickness: 0.5,
            color: RULE,
          });
        };
        drawRow(
          b.head.map((h) => h.toUpperCase()),
          true,
        );
        for (const r of b.rows) drawRow(r, false);
        y -= 8;
        break;
      }
      case 'space':
        y -= b.h;
        break;
    }
  }

  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const label = `${title}  ·  ${i + 1} of ${pages.length}`;
    p.drawText(label, {
      x: A4.w - MX - regular.widthOfTextAtSize(label, 8),
      y: 34,
      size: 8,
      font: regular,
      color: MUTED,
    });
  });
  return doc.save();
}

const updatedLine = (updated: string) => `Last updated ${longDate(updated)}`;

export function leavePdf(policy: LeavePolicy, updated: string) {
  const years = holidaysByYear(policy.holidays);
  const blocks: Block[] = [
    { t: 'h1', text: 'Holiday & leave policy' },
    { t: 'meta', text: updatedLine(updated) },
    { t: 'box', label: 'In short', text: policy.inShort },
    { t: 'h2', text: 'The rules' },
    { t: 'numbered', items: policy.rules },
  ];
  if (policy.example)
    blocks.push(
      { t: 'h3', text: 'An example' },
      { t: 'p', text: policy.example },
    );
  for (const [year, list] of Array.from(years.entries())) {
    blocks.push(
      { t: 'h2', text: `Holidays ${year}` },
      {
        t: 'table',
        head: ['Date', 'Day', 'Holiday'],
        widths: [110, 60, WIDTH - 170],
        rows: list.map((h) => [
          longDate(h.date),
          weekdayName(h.date),
          h.optional ? `${h.name} (optional)` : h.name,
        ]),
      },
    );
  }
  return render('Holiday & leave policy', blocks);
}

export function principlesPdf(doc: PrinciplesDoc, updated: string) {
  const blocks: Block[] = [
    { t: 'h1', text: 'Core principles' },
    { t: 'meta', text: updatedLine(updated) },
    { t: 'h2', text: doc.intro.title },
  ];
  if (doc.intro.body) blocks.push({ t: 'p', text: doc.intro.body });
  if (doc.intro.dreams.length)
    blocks.push({ t: 'bullets', items: doc.intro.dreams });
  blocks.push({ t: 'h2', text: doc.how.title });
  if (doc.how.body) blocks.push({ t: 'p', text: doc.how.body });
  doc.principles.forEach((p, i) => {
    blocks.push(
      { t: 'h2', text: `${i + 1}. ${p.title}` },
      { t: 'box', label: 'In short', text: p.short },
    );
    if (p.strike?.length) blocks.push({ t: 'p', text: p.strike.join(' · ') });
    if (p.body) blocks.push({ t: 'p', text: p.body });
    if (p.looksLike.length)
      blocks.push(
        { t: 'h3', text: 'Looks like' },
        { t: 'bullets', items: p.looksLike },
      );
    if (p.notThis?.length)
      blocks.push(
        { t: 'h3', text: 'Not this' },
        { t: 'bullets', items: p.notThis },
      );
    blocks.push({ t: 'p', text: `Ask yourself: ${p.ask}`, muted: true });
  });
  if (doc.closing)
    blocks.push({ t: 'space', h: 10 }, { t: 'h3', text: doc.closing });
  return render('Core principles', blocks);
}
