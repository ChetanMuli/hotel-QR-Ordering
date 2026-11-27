import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import ExcelJS from 'exceljs';
import { config } from '../config.js';
import { buildUpiUri } from './payments.js';

const money = n => 'Rs. ' + Number(n).toFixed(2);
export async function billPdf({ hotel, table, bill, items, payments }, res) {
  const due = Math.max(0, +(bill.total - bill.paid_amount).toFixed(2));
  const upiUri = bill.status !== 'PAID' && due > 0 ? buildUpiUri(hotel, due, `Bill ${bill.bill_number} Table ${table.number}`, bill.bill_number) : null;
  const upiPng = upiUri ? await QRCode.toBuffer(upiUri, { width: 220, margin: 1 }) : null;
  const doc = new PDFDocument({ size: [300, 620 + items.length * 20 + (upiPng ? 155 : 0)], margin: 16 });
  doc.pipe(res);
  doc.fontSize(14).text(hotel.name, { align: 'center' });
  doc.fontSize(8);
  if (hotel.address) doc.text(hotel.address, { align: 'center' });
  if (hotel.gstin) doc.text('GSTIN: ' + hotel.gstin, { align: 'center' });
  doc.moveDown().text(`Bill: ${bill.bill_number}    Table: ${table.number}${table.floor ? ` (${table.floor})` : ''}`).text('Date: ' + new Date(bill.generated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));
  doc.moveDown(0.5).text('------------------------------------------------');
  for (const i of items) {
    doc.text(`${i.qty} x ${i.name}`, { continued: true }).text(money(i.line_total), { align: 'right' });
    if (i.options_json) doc.fontSize(7).fillColor('#555').text('   ' + JSON.parse(i.options_json).map(o => o.name).join(', ')).fillColor('black').fontSize(8);
  }
  doc.text('------------------------------------------------');
  const row = (l, v) => doc.text(l, { continued: true }).text(money(v), { align: 'right' });
  row('Subtotal', bill.subtotal);
  if (bill.discount > 0) row('Discount', -bill.discount);
  if (bill.service_charge > 0) row('Service charge', bill.service_charge);
  row(`GST (${hotel.tax_percent}%)`, bill.tax);
  if (bill.tip > 0) row('Tip', bill.tip);
  doc.fontSize(11); row('TOTAL', bill.total); doc.fontSize(8);
  const ok = payments.filter(p => p.status === 'SUCCESS' && p.amount > 0);
  if (ok.length) { doc.moveDown(0.5).text('Payments:'); ok.forEach(p => row('  ' + p.mode, p.amount)); }
  if (upiPng) {
    doc.moveDown(0.7).fontSize(9).text(`Scan & Pay ${money(due)} via PhonePe / GPay / UPI`, { align: 'center' });
    doc.image(upiPng, 95, doc.y + 4, { width: 110 });
    doc.y += 118;
    doc.fontSize(7).fillColor('#555').text(`UPI ID: ${hotel.upi_id}`, { align: 'center' }).fillColor('black').fontSize(8);
  }
  doc.moveDown().text(bill.status === 'PAID' ? 'PAID - Thank you! Visit again.' : 'Payment pending', { align: 'center' });
  doc.end();
}

export async function qrSheetPdf({ hotel, tables, baseUrl }, res) {
  const origin = baseUrl || config.appUrl;
  const doc = new PDFDocument({ size: 'A4', margin: 30 });
  doc.pipe(res);
  const cellW = 255, cellH = 380;
  let n = 0;
  for (const t of tables) {
    if (n && n % 4 === 0) doc.addPage();
    const col = n % 2, row = Math.floor((n % 4) / 2);
    const x = 30 + col * (cellW + 15), y = 30 + row * (cellH + 15);
    const url = `${origin}/t/${hotel.slug}/${t.qr_token}`;
    const png = await QRCode.toBuffer(url, { width: 400, margin: 1, color: { dark: '#0F172A' } });
    doc.roundedRect(x, y, cellW, cellH, 12).lineWidth(2).strokeColor(hotel.brand_color || '#EA580C').stroke();
    doc.fillColor(hotel.brand_color || '#EA580C').fontSize(16).text(hotel.name, x + 10, y + 16, { width: cellW - 20, align: 'center' });
    doc.image(png, x + 28, y + 58, { width: cellW - 56 });
    doc.fillColor('#0F172A').fontSize(24).text('Table ' + t.number, x + 10, y + 292, { width: cellW - 20, align: 'center' });
    const loc = [t.floor, t.area].filter(Boolean).join(' · ');
    if (loc) doc.fontSize(11).fillColor('#475569').text(loc, x + 10, y + 324, { width: cellW - 20, align: 'center' });
    doc.fontSize(10).fillColor('#64748B').text('Scan to order & pay', x + 10, y + 344, { width: cellW - 20, align: 'center' });
    n++;
  }
  if (!n) doc.text('No tables');
  doc.end();
}

export function tablePdf(title, rows, res) {
  const doc = new PDFDocument({ size: 'A4', margin: 30, layout: 'landscape' });
  doc.pipe(res);
  doc.fontSize(14).text(title).moveDown(0.5).fontSize(8);
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const w = cols.length ? (doc.page.width - 60) / cols.length : 100;
  const line = vals => { const y = doc.y; vals.forEach((v, i) => doc.text(String(v ?? ''), 30 + i * w, y, { width: w - 4, lineBreak: false })); doc.y = y + 13; if (doc.y > doc.page.height - 50) doc.addPage(); };
  line(cols); rows.forEach(r => line(cols.map(c => r[c])));
  doc.end();
}
export const toCsv = rows => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  return [cols.join(','), ...rows.map(r => cols.map(c => esc(r[c])).join(','))].join('\n');
};

export async function tableXlsx(title, rows, res) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title.slice(0, 31) || 'Report');
  if (rows.length) {
    const cols = Object.keys(rows[0]);
    ws.columns = cols.map(c => ({ header: c.replace(/_/g, ' ').toUpperCase(), key: c, width: Math.max(14, c.length + 4) }));
    ws.getRow(1).font = { bold: true };
    rows.forEach(r => ws.addRow(r));
  } else {
    ws.addRow(['No data in selected range']);
  }
  await wb.xlsx.write(res);
  res.end();
}
