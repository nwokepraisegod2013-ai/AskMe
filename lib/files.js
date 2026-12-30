import { Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell, TextRun } from 'docx';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import PptxGenJS from 'pptxgenjs';

const clean = s => s.replace(/\*\*|__|`/g, '');

// Groups markdown into headings, bullets, tables and paragraphs.
function blocks(md) {
  const out = [];
  for (const line of md.split('\n')) {
    const h = line.match(/^(#{1,3})\s+(.*)/);
    const b = line.match(/^\s*[-*]\s+(.*)/);
    if (h) out.push({ type: 'h', level: h[1].length, text: clean(h[2]) });
    else if (b) out.push({ type: 'li', text: clean(b[1]) });
    else if (line.trim().startsWith('|')) {
      if (/^[\s|:-]+$/.test(line)) continue;
      const row = line.trim().replace(/^\||\|$/g, '').split('|').map(c => clean(c.trim()));
      if (out.at(-1)?.type === 'table') out.at(-1).rows.push(row);
      else out.push({ type: 'table', rows: [row] });
    } else if (line.trim()) out.push({ type: 'p', text: clean(line) });
  }
  return out;
}

async function docx(md) {
  const levels = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3];
  const children = blocks(md).map(b => {
    if (b.type === 'table') return new Table({ rows: b.rows.map(r => new TableRow({
      children: r.map(c => new TableCell({ children: [new Paragraph({ children: [new TextRun(c)] })] })),
    })) });
    return new Paragraph({ text: b.text, heading: b.type === 'h' ? levels[b.level - 1] : undefined,
      bullet: b.type === 'li' ? { level: 0 } : undefined, spacing: { after: 140 } });
  });
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}

function pdf(md) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 56 });
    const parts = [];
    doc.on('data', d => parts.push(d)).on('end', () => resolve(Buffer.concat(parts))).on('error', reject);
    for (const b of blocks(md)) {
      if (b.type === 'h') doc.font('Helvetica-Bold').fontSize([20, 15, 13][b.level - 1]).text(b.text).moveDown(0.4);
      else if (b.type === 'table') { doc.font('Helvetica').fontSize(10).table({ data: b.rows }); doc.moveDown(); }
      else doc.font('Helvetica').fontSize(11).text(b.type === 'li' ? `•  ${b.text}` : b.text, { lineGap: 3 }).moveDown(0.4);
    }
    doc.end();
  });
}

const csvRow = line => [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)]
  .map(m => m[1] !== undefined ? m[1].replaceAll('""', '"') : m[2]);

async function xlsx(text) {
  const book = new ExcelJS.Workbook();
  let sheet;
  for (const line of text.split('\n')) {
    const name = line.match(/^## Sheet:\s*(.+)/);
    if (name) { sheet = book.addWorksheet(name[1].slice(0, 31)); continue; }
    if (!line.trim()) continue;
    sheet ||= book.addWorksheet('Sheet1');
    sheet.addRow(csvRow(line).map(v => v.startsWith('=') ? { formula: v.slice(1) }
      : v.trim() !== '' && !/^0\d/.test(v) && !isNaN(v) ? Number(v) : v));
  }
  book.eachSheet(s => { s.getRow(1).font = { bold: true }; s.columns.forEach(c => (c.width = 20)); });
  return Buffer.from(await book.xlsx.writeBuffer());
}

async function pptx(md) {
  const deck = new PptxGenJS();
  for (const part of md.split(/^(?=##? )/m).filter(s => s.trim())) {
    const [title, ...body] = part.trim().split('\n');
    const slide = deck.addSlide();
    slide.addText(clean(title.replace(/^#+\s*/, '')), { x: 0.5, y: 0.3, w: 9, h: 0.9, fontSize: 28, bold: true });
    slide.addText(clean(body.join('\n').replace(/^\s*[-*]\s+/gm, '• ')), { x: 0.5, y: 1.4, w: 9, h: 3.8, fontSize: 16, valign: 'top', fit: 'shrink' });
  }
  return deck.write({ outputType: 'nodebuffer' });
}

export async function build(name, content) {
  const make = { docx, pdf, xlsx, pptx }[name.split('.').pop().toLowerCase()];
  return make ? make(content) : Buffer.from(content);
}
