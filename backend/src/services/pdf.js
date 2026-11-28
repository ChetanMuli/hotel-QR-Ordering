import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import ExcelJS from 'exceljs';
import { config } from '../config.js';
import { buildUpiUri } from './payments.js';

const money = n => 'Rs. ' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFmt = n => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MONEY_COLS = new Set(['revenue', 'avg_bill', 'discounts', 'tax', 'amount', 'sales', 'amount_collected']);
const SUM_COLS = new Set(['bills', 'revenue', 'discounts', 'tax', 'payments', 'amount', 'qty', 'sales', 'sessions', 'orders_taken', 'payments_taken', 'amount_collected']);

const COL_LABELS = {
  period: 'Period',
  bills: 'Bills',
  revenue: 'Revenue (Rs.)',
  avg_bill: 'Avg Bill (Rs.)',
  discounts: 'Discounts (Rs.)',
  tax: 'Tax / GST (Rs.)',
  mode: 'Payment Mode',
  confirmation: 'Confirmation',
  payments: 'Payments',
  amount: 'Amount (Rs.)',
  item: 'Item Name',
  qty: 'Qty Sold',
  sales: 'Total Sales (Rs.)',
  category: 'Category',
  hour: 'Hour of Day',
  table: 'Table',
  sessions: 'Sessions',
  avg_turnover_min: 'Avg Stay (min)',
  staff: 'Staff Member',
  role: 'Role',
  orders_taken: 'Orders Taken',
  payments_taken: 'Payments Confirmed',
  amount_collected: 'Amount Collected (Rs.)',
  type: 'Type',
  ref: 'Reference',
  reason: 'Reason',
  at: 'Date & Time',
  rating: 'Rating (1-5)',
  comment: 'Guest Feedback',
  created_at: 'Date & Time',
  date: 'Date',
  time: 'Time',
  order_id: 'Order #',
  floor: 'Floor',
  area: 'Area',
  station: 'Station',
  status: 'Status',
};

const humanCol = c => COL_LABELS[c] || c.replace(/_/g, ' ').replace(/\b\w/g, m => m.toUpperCase());

function formatCell(col, val) {
  if (val == null || val === '') return '-';
  if (val instanceof Date) {
    return val.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  if (col === 'hour' && !Number.isNaN(Number(val))) {
    const h = Number(val);
    const suffix = h >= 12 ? 'PM' : 'AM';
    const hr12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(hr12).padStart(2, '0')}:00 ${suffix}`;
  }
  if (MONEY_COLS.has(col) && !Number.isNaN(Number(val))) return money(val);
  return String(val);
}

export async function billPdf({ hotel, table, bill, items, payments }, res) {
  const due = Math.max(0, +(bill.total - bill.paid_amount).toFixed(2));
  const upiUri = bill.status !== 'PAID' && due > 0 ? buildUpiUri(hotel, due, `Bill ${bill.bill_number} Table ${table.number}`, bill.bill_number) : null;
  const upiPng = upiUri ? await QRCode.toBuffer(upiUri, { width: 220, margin: 1 }) : null;
  const okPayments = (payments || []).filter(p => p.status === 'SUCCESS' && Number(p.amount) > 0);
  const optionLines = items.reduce((n, i) => n + (i.options_json ? 1 : 0), 0);
  const estHeight = Math.max(540, 420 + items.length * 26 + optionLines * 12 + okPayments.length * 16 + (upiPng ? 175 : 0));

  const doc = new PDFDocument({ size: [300, estHeight], margin: 14 });
  doc.pipe(res);
  const W = 272; // 300 - 2*14

  // Header Banner
  doc.rect(0, 0, 300, 62).fill('#0F172A');
  doc.rect(0, 62, 300, 3).fill(hotel.brand_color || '#EA580C');
  doc.fillColor('#FDBA74').font('Helvetica-Bold').fontSize(7).text('TAX INVOICE / BILL OF SUPPLY', 14, 11, { width: W, align: 'center', characterSpacing: 1.2 });
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13).text(hotel.name || 'Restaurant', 14, 24, { width: W, align: 'center', lineBreak: false });
  doc.fillColor('#CBD5E1').font('Helvetica').fontSize(7);
  const subParts = [hotel.address, hotel.phone ? `Ph: ${hotel.phone}` : '', hotel.gstin ? `GSTIN: ${hotel.gstin}` : ''].filter(Boolean);
  if (subParts.length) doc.text(subParts.join(' · '), 14, 42, { width: W, align: 'center', height: 18 });

  // Bill Metadata Card
  let y = 74;
  doc.roundedRect(14, y, W, 42, 6).fillAndStroke('#F8FAFC', '#E2E8F0');
  const istDate = new Date(bill.generated_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  doc.fillColor('#64748B').font('Helvetica').fontSize(7).text('BILL NO.', 22, y + 7);
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(String(bill.bill_number || '-'), 22, y + 16);
  doc.fillColor('#64748B').font('Helvetica').fontSize(7).text(`Table ${table.number}${table.floor ? ` · ${table.floor}` : ''}`, 22, y + 29);

  doc.fillColor('#64748B').font('Helvetica').fontSize(7).text('DATE & TIME', 150, y + 7, { width: 128, align: 'right' });
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8).text(istDate, 150, y + 16, { width: 128, align: 'right' });
  const isPaid = bill.status === 'PAID';
  doc.fillColor(isPaid ? '#059669' : '#D97706').font('Helvetica-Bold').fontSize(7.5).text(isPaid ? 'STATUS: PAID' : 'STATUS: PAYMENT DUE', 150, y + 29, { width: 128, align: 'right' });

  // Items Table Header
  y += 52;
  doc.rect(14, y, W, 17).fill('#F1F5F9');
  doc.fillColor('#475569').font('Helvetica-Bold').fontSize(7);
  doc.text('ITEM', 19, y + 5, { width: 145 });
  doc.text('QTY', 164, y + 5, { width: 24, align: 'center' });
  doc.text('RATE', 188, y + 5, { width: 42, align: 'right' });
  doc.text('AMT', 230, y + 5, { width: 50, align: 'right' });
  y += 21;

  for (const i of items) {
    const itemName = String(i.name || '');
    doc.font('Helvetica-Bold').fontSize(8);
    const nameH = doc.heightOfString(itemName, { width: 142 });
    const opts = i.options_json ? JSON.parse(i.options_json) : [];
    const optText = opts.length ? opts.map(o => o.name).join(', ') : '';
    const optH = optText ? 10 : 0;
    const rowH = Math.max(15, nameH) + optH + 5;

    doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8).text(itemName, 19, y, { width: 142 });
    doc.fillColor('#334155').font('Helvetica').fontSize(8);
    doc.text(String(i.qty), 164, y, { width: 24, align: 'center' });
    doc.text(numFmt(i.unit_price), 188, y, { width: 42, align: 'right' });
    doc.fillColor('#0F172A').font('Helvetica-Bold').text(numFmt(i.line_total), 230, y, { width: 50, align: 'right' });
    if (optText) {
      doc.fillColor('#64748B').font('Helvetica').fontSize(6.8).text(optText, 19, y + nameH + 1, { width: 142 });
    }
    y += rowH;
    doc.moveTo(14, y - 2).lineTo(286, y - 2).lineWidth(0.5).strokeColor('#E2E8F0').stroke();
  }

  // Summary Block
  y += 6;
  const sumRow = (label, val, bold = false, color = '#334155') => {
    doc.fillColor(color).font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 9 : 8);
    doc.text(label, 19, y, { width: 155 });
    doc.text(val, 174, y, { width: 106, align: 'right' });
    y += bold ? 15 : 13;
  };
  sumRow('Subtotal', money(bill.subtotal));
  if (Number(bill.discount) > 0) sumRow('Discount', '- ' + money(bill.discount), false, '#059669');
  if (Number(bill.service_charge) > 0) sumRow('Service Charge', money(bill.service_charge));
  sumRow(`GST (${hotel.tax_percent}%)`, money(bill.tax));
  if (Number(bill.tip) > 0) sumRow('Staff Tip', money(bill.tip));

  y += 2;
  doc.roundedRect(14, y, W, isPaid || Number(bill.paid_amount) > 0 ? 40 : 24, 5).fill('#FFF7ED');
  doc.roundedRect(14, y, W, isPaid || Number(bill.paid_amount) > 0 ? 40 : 24, 5).lineWidth(0.8).strokeColor('#FED7AA').stroke();
  y += 6;
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(10);
  doc.text('GRAND TOTAL', 22, y, { width: 130 });
  doc.fillColor('#EA580C').text(money(bill.total), 152, y, { width: 126, align: 'right' });
  y += 16;
  if (isPaid || Number(bill.paid_amount) > 0) {
    doc.fillColor('#475569').font('Helvetica').fontSize(7.5).text(`Paid: ${money(bill.paid_amount)}`, 22, y, { width: 130 });
    doc.fillColor(due > 0 ? '#DC2626' : '#059669').font('Helvetica-Bold').text(due > 0 ? `Balance Due: ${money(due)}` : 'Settled in Full', 152, y, { width: 126, align: 'right' });
    y += 18;
  } else {
    y += 8;
  }

  if (okPayments.length) {
    y += 4;
    doc.fillColor('#64748B').font('Helvetica-Bold').fontSize(7).text('PAYMENT DETAILS', 19, y);
    y += 11;
    okPayments.forEach(p => sumRow(`  ${p.mode}${p.reference ? ` (${p.reference})` : ''}`, money(p.amount)));
  }

  if (upiPng) {
    y += 6;
    doc.roundedRect(14, y, W, 146, 8).fillAndStroke('#FFFFFF', '#CBD5E1');
    doc.fillColor('#059669').font('Helvetica-Bold').fontSize(8).text(`SCAN & PAY EXACT ${money(due)}`, 20, y + 8, { width: W - 12, align: 'center' });
    doc.image(upiPng, 99, y + 21, { width: 102 });
    doc.fillColor('#475569').font('Helvetica').fontSize(7).text(`PhonePe · GPay · Paytm · Any UPI`, 20, y + 125, { width: W - 12, align: 'center' });
    if (hotel.upi_id) doc.fillColor('#64748B').fontSize(6.8).text(`UPI ID: ${hotel.upi_id}`, 20, y + 135, { width: W - 12, align: 'center' });
    y += 154;
  }

  y += 10;
  doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8.5).text(isPaid ? 'Thank you for dining with us! Visit again.' : 'Please settle bill at counter or scan UPI QR above.', 14, y, { width: W, align: 'center' });
  y += 14;
  doc.fillColor('#94A3B8').font('Helvetica').fontSize(6.8).text('Powered by KairoEdge Technologies Pvt Ltd', 14, y, { width: W, align: 'center' });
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

export function tablePdf(title, rows, res, meta = {}) {
  const doc = new PDFDocument({ size: 'A4', margin: 28, layout: 'landscape' });
  doc.pipe(res);
  const margin = 28;
  const availW = doc.page.width - margin * 2; // ~785
  const genAt = meta.generatedAt || new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const drawPageHeader = () => {
    doc.rect(0, 0, doc.page.width, 54).fill('#0F172A');
    doc.rect(0, 54, doc.page.width, 3).fill('#EA580C');
    doc.fillColor('#FDBA74').font('Helvetica-Bold').fontSize(8).text((meta.hotelName || 'HOTEL QR SAAS').toUpperCase(), margin, 11, { width: availW * 0.65 });
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(title, margin, 23, { width: availW * 0.65, lineBreak: false });
    doc.fillColor('#CBD5E1').font('Helvetica').fontSize(8).text(meta.period ? `Period: ${meta.period}` : '', margin + availW * 0.65, 16, { width: availW * 0.35, align: 'right' });
    doc.fillColor('#94A3B8').fontSize(7.5).text(`Generated: ${genAt}  ·  ${rows.length} row(s)`, margin + availW * 0.65, 30, { width: availW * 0.35, align: 'right' });
    doc.y = 70;
  };

  const drawFooter = () => {
    doc.fillColor('#94A3B8').font('Helvetica').fontSize(7).text('Powered by KairoEdge Technologies Pvt Ltd', margin, doc.page.height - 20, { width: availW, align: 'center', lineBreak: false });
  };

  drawPageHeader();
  if (!rows.length) {
    doc.fillColor('#64748B').font('Helvetica').fontSize(11).text('No records found for the selected timeframe.', margin, 90, { width: availW, align: 'center' });
    drawFooter();
    doc.end();
    return;
  }

  const cols = Object.keys(rows[0]);
  // Proportional column widths based on header & sample content lengths
  const weights = cols.map(c => {
    const headerLen = humanCol(c).length;
    const maxCell = rows.slice(0, 50).reduce((mx, r) => Math.max(mx, formatCell(c, r[c]).length), headerLen);
    return Math.min(34, Math.max(8, maxCell + 2));
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const widths = weights.map(w => (w / totalWeight) * availW);

  const drawTableHeader = () => {
    const hy = doc.y;
    doc.rect(margin, hy, availW, 20).fill('#1E293B');
    let cx = margin;
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7.5);
    cols.forEach((c, i) => {
      const rightAlign = MONEY_COLS.has(c) || (rows[0][c] != null && typeof rows[0][c] === 'number' && !['hour', 'rating'].includes(c));
      doc.text(humanCol(c), cx + 5, hy + 6, { width: widths[i] - 10, align: rightAlign ? 'right' : 'left', lineBreak: false });
      cx += widths[i];
    });
    doc.y = hy + 20;
  };

  drawTableHeader();
  rows.forEach((r, idx) => {
    doc.font('Helvetica').fontSize(7.5);
    let maxH = 16;
    cols.forEach((c, i) => {
      const h = doc.heightOfString(formatCell(c, r[c]), { width: widths[i] - 10 }) + 8;
      if (h > maxH) maxH = h;
    });
    maxH = Math.min(maxH, 42);
    if (doc.y + maxH > doc.page.height - 46) {
      drawFooter();
      doc.addPage();
      drawPageHeader();
      drawTableHeader();
    }
    const ry = doc.y;
    if (idx % 2 === 1) doc.rect(margin, ry, availW, maxH).fill('#F8FAFC');
    let cx = margin;
    cols.forEach((c, i) => {
      const isNum = MONEY_COLS.has(c) || (r[c] != null && typeof r[c] === 'number' && !['hour', 'rating'].includes(c));
      doc.fillColor(MONEY_COLS.has(c) ? '#0F172A' : '#334155').font(MONEY_COLS.has(c) ? 'Helvetica-Bold' : 'Helvetica').fontSize(7.5);
      doc.text(formatCell(c, r[c]), cx + 5, ry + 5, { width: widths[i] - 10, height: maxH - 6, align: isNum ? 'right' : 'left' });
      cx += widths[i];
    });
    doc.moveTo(margin, ry + maxH).lineTo(margin + availW, ry + maxH).lineWidth(0.4).strokeColor('#E2E8F0').stroke();
    doc.y = ry + maxH;
  });

  // Summary Totals Row if any summable numeric column exists
  if (cols.some(c => SUM_COLS.has(c))) {
    if (doc.y + 24 > doc.page.height - 32) {
      drawFooter();
      doc.addPage();
      drawPageHeader();
    }
    const ty = doc.y + 2;
    doc.rect(margin, ty, availW, 20).fill('#FFF7ED');
    doc.rect(margin, ty, availW, 20).lineWidth(0.7).strokeColor('#FDBA74').stroke();
    let cx = margin;
    cols.forEach((c, i) => {
      doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(8);
      let text = '';
      if (i === 0) text = 'TOTAL';
      else if (SUM_COLS.has(c)) {
        const sum = rows.reduce((acc, r) => acc + Number(r[c] || 0), 0);
        text = MONEY_COLS.has(c) ? money(sum) : String(Math.round(sum * 100) / 100);
      }
      if (text) doc.text(text, cx + 5, ty + 6, { width: widths[i] - 10, align: i === 0 ? 'left' : 'right', lineBreak: false });
      cx += widths[i];
    });
  }

  drawFooter();
  doc.end();
}

export const toCsv = rows => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  const esc = (c, v) => {
    let s = '';
    if (v instanceof Date) s = v.toISOString().slice(0, 19).replace('T', ' ');
    else s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '\uFEFF' + [cols.join(','), ...rows.map(r => cols.map(c => esc(c, r[c])).join(','))].join('\n');
};

export async function tableXlsx(title, rows, res, meta = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'KairoEdge Technologies Pvt Ltd';
  wb.created = new Date();
  const ws = wb.addWorksheet(title.slice(0, 31) || 'Report', { views: [{ state: 'frozen', ySplit: 4 }] });

  if (!rows.length) {
    ws.addRow([meta.hotelName || 'Hotel QR SaaS']);
    ws.addRow([title, meta.period || '']);
    ws.addRow(['No data in selected range']);
    await wb.xlsx.write(res);
    res.end();
    return;
  }

  const cols = Object.keys(rows[0]);
  const colCount = cols.length;

  // Row 1: Title Banner
  ws.mergeCells(1, 1, 1, colCount);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = `${meta.hotelName ? `${meta.hotelName} — ` : ''}${title}`;
  titleCell.font = { bold: true, size: 14, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(1).height = 28;

  // Row 2: Subtitle / Period
  ws.mergeCells(2, 1, 2, colCount);
  const subCell = ws.getCell(2, 1);
  const genAt = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  subCell.value = `${meta.period ? `Period: ${meta.period}   |   ` : ''}Generated: ${genAt}   |   Total Records: ${rows.length}`;
  subCell.font = { size: 10, color: { argb: 'FF475569' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  ws.getRow(2).height = 20;

  ws.getRow(3).height = 8;

  // Row 4: Table Headers
  const hdrRow = ws.getRow(4);
  hdrRow.height = 24;
  cols.forEach((c, idx) => {
    const cell = hdrRow.getCell(idx + 1);
    cell.value = humanCol(c);
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEA580C' } };
    cell.alignment = { vertical: 'middle', horizontal: MONEY_COLS.has(c) ? 'right' : 'left' };
    cell.border = { bottom: { style: 'thin', color: { argb: 'FFC2410C' } } };
  });

  // Data Rows
  const maxLengths = cols.map(c => humanCol(c).length + 4);
  rows.forEach((r, rIdx) => {
    const rowObj = ws.getRow(5 + rIdx);
    rowObj.height = 20;
    cols.forEach((c, cIdx) => {
      const raw = r[c];
      const cell = rowObj.getCell(cIdx + 1);
      if (MONEY_COLS.has(c) && raw != null && !Number.isNaN(Number(raw))) {
        cell.value = Number(raw);
        cell.numFmt = '"₹"#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else if (raw != null && typeof raw === 'number') {
        cell.value = raw;
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      } else {
        const str = formatCell(c, raw);
        cell.value = str;
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      }
      if (rIdx % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } };
      const dispLen = String(cell.value ?? '').length + 3;
      if (dispLen > maxLengths[cIdx]) maxLengths[cIdx] = dispLen;
    });
  });

  // Totals Row
  let nextRowNum = 5 + rows.length;
  if (cols.some(c => SUM_COLS.has(c))) {
    const totRow = ws.getRow(nextRowNum);
    totRow.height = 23;
    cols.forEach((c, cIdx) => {
      const cell = totRow.getCell(cIdx + 1);
      if (cIdx === 0) {
        cell.value = 'TOTAL';
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
      } else if (SUM_COLS.has(c)) {
        const sum = rows.reduce((acc, r) => acc + Number(r[c] || 0), 0);
        cell.value = Math.round(sum * 100) / 100;
        if (MONEY_COLS.has(c)) cell.numFmt = '"₹"#,##0.00';
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
      }
      cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF7ED' } };
      cell.border = { top: { style: 'thin', color: { argb: 'FFFDBA74' } }, bottom: { style: 'double', color: { argb: 'FFFDBA74' } } };
    });
    nextRowNum += 1;
  }

  // Footer
  const footRow = ws.getRow(nextRowNum + 1);
  ws.mergeCells(nextRowNum + 1, 1, nextRowNum + 1, colCount);
  footRow.getCell(1).value = 'Powered by KairoEdge Technologies Pvt Ltd';
  footRow.getCell(1).font = { italic: true, size: 9, color: { argb: 'FF94A3B8' } };

  // Auto-fit Column Widths
  cols.forEach((c, idx) => {
    ws.getColumn(idx + 1).width = Math.min(44, Math.max(13, maxLengths[idx] + 2));
  });

  await wb.xlsx.write(res);
  res.end();
}
