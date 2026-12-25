const crypto = require('crypto');
const QRCode = require('qrcode');
const PDFDocument = require('pdfkit');

const QR_PREFIX = 'FEST1';
const QR_RE = /^FEST1\.([A-Z0-9]{16})\.(TKT-\d{4,})\.([A-Za-z0-9_-]{43})$/;
const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function signPayload(qrId, ticketNo, secretHex) {
  return crypto
    .createHmac('sha256', Buffer.from(secretHex, 'hex'))
    .update(`${QR_PREFIX}.${qrId}.${ticketNo}`)
    .digest('base64url');
}

function qrTextFor(ticket, secretHex) {
  return `${QR_PREFIX}.${ticket.qrId}.${ticket.ticketNo}.${signPayload(ticket.qrId, ticket.ticketNo, secretHex)}`;
}

function parseQr(text, secretHex) {
  if (typeof text !== 'string') return null;
  const m = QR_RE.exec(text.trim());
  if (!m) return null;
  const [, qrId, ticketNo, sig] = m;
  const expected = signPayload(qrId, ticketNo, secretHex);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { qrId, ticketNo };
}

function formatDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  const [, y, mo, d] = m;
  return `${Number(d)} ${MONTHS[Number(mo) - 1] || mo} ${y}`;
}

function formatTime(hhmm) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return String(hhmm || '');
  const h = Number(m[1]);
  const min = m[2];
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${min} ${ampm}`;
}

function fitFontSize(doc, text, fontName, maxWidth, startSize, minSize = 11) {
  let size = startSize;
  while (size > minSize) {
    doc.font(fontName).fontSize(size);
    if (doc.widthOfString(text) <= maxWidth) break;
    size -= 1;
  }
  return size;
}

async function makeQrPng(text, width = 600) {
  return QRCode.toBuffer(text, {
    type: 'png',
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
  });
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function ticketDate(ticket) {
  if (ticket.date) return formatDate(ticket.date);
  const d = ticket.createdAt ? new Date(ticket.createdAt) : new Date();
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function ticketTime(ticket) {
  if (ticket.time) return formatTime(ticket.time);
  const d = ticket.createdAt ? new Date(ticket.createdAt) : new Date();
  return formatTime(pad2(d.getHours()) + ':' + pad2(d.getMinutes()));
}

async function buildTicketPdf(ticket, festival, qrText) {
  const qrPng = await makeQrPng(qrText, 640);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A5',
      margin: 0,
      info: {
        Title: `Entry Pass ${ticket.ticketNo}`,
        Author: festival.name,
        Subject: 'Festival Entry Pass',
      },
    });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; // ~419.53
    const H = doc.page.height; // ~595.28
    const M = 28;
    const INNER = W - M * 2;
    const INDIGO = '#4338ca';
    const AMBER = '#f59e0b';
    const DARK = '#111827';
    const MUTED = '#6b7280';
    const LINE = '#d1d5db';
    const SOFT = '#eef2ff';

    // Page background
    doc.rect(0, 0, W, H).fill('#ffffff');

    // Header band
    doc.rect(0, 0, W, 86).fill(INDIGO);
    doc.rect(0, 86, W, 5).fill(AMBER);

    // Festival name (auto-fit on one line)
    const name = String(festival.name || 'Festival');
    const nameSize = fitFontSize(doc, name, 'Helvetica-Bold', INNER, 22, 11);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(nameSize)
      .text(name, M, 24, { width: INNER, align: 'center', lineBreak: false });

    // Subtitle
    doc
      .fillColor('#c7d2fe')
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('E N T R Y   P A S S', M, 60, { width: INNER, align: 'center', lineBreak: false });

    // Row 1: Ticket No + Mobile
    let y = 108;
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('TICKET NO.', M, y);
    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(14).text(ticket.ticketNo, M, y + 11);
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('MOBILE', M, y, { width: INNER, align: 'right' });
    doc
      .fillColor(DARK)
      .font('Helvetica-Bold')
      .fontSize(14)
      .text(String(ticket.mobile || ''), M, y + 11, { width: INNER, align: 'right' });

    // Divider
    y = 148;
    doc.moveTo(M, y).lineTo(W - M, y).lineWidth(1).strokeColor(LINE).stroke();

    // Row 2: Date + Time (ticket banate waqt ka auto date/time)
    y = 162;
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('DATE', M, y);
    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(13).text(ticketDate(ticket), M, y + 11);
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('TIME', M, y, { width: INNER, align: 'right' });
    doc
      .fillColor(DARK)
      .font('Helvetica-Bold')
      .fontSize(13)
      .text(ticketTime(ticket), M, y + 11, { width: INNER, align: 'right' });

    // Row 3: Male / Female / Children quantity boxes
    const boxY = 208;
    const boxH = 56;
    const gap = 8;
    const boxW = (INNER - gap * 2) / 3;
    const qty = [
      { label: 'MALE', value: ticket.male },
      { label: 'FEMALE', value: ticket.female },
      { label: 'CHILDREN', value: ticket.children },
    ];
    qty.forEach((q, i) => {
      const x = M + i * (boxW + gap);
      doc.roundedRect(x, boxY, boxW, boxH, 10).fill(SOFT);
      doc
        .fillColor(MUTED)
        .font('Helvetica-Bold')
        .fontSize(8)
        .text(q.label, x, boxY + 10, { width: boxW, align: 'center' });
      doc
        .fillColor(DARK)
        .font('Helvetica-Bold')
        .fontSize(20)
        .text(String(q.value == null ? 0 : q.value), x, boxY + 23, { width: boxW, align: 'center' });
    });

    // Row 4: Ticket price (total) + per-person breakdown
    y = 282;
    const totalPrice = ticket.price != null ? ticket.price : (ticket.rate || 0) * (ticket.totalPersons || 0);
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('TICKET PRICE', M, y);
    doc.fillColor(DARK).font('Helvetica-Bold').fontSize(16).text(`Rs. ${totalPrice}`, M, y + 11);
    if (ticket.rate != null && ticket.totalPersons != null) {
      doc
        .fillColor(MUTED)
        .font('Helvetica')
        .fontSize(9)
        .text(`${ticket.totalPersons} person(s) x Rs. ${ticket.rate}`, M, y + 14, { width: INNER, align: 'right' });
    }

    // Venue / Address
    y = 322;
    doc.fillColor(MUTED).font('Helvetica-Bold').fontSize(8).text('VENUE / ADDRESS', M, y);
    doc.fillColor(DARK).font('Helvetica').fontSize(11).text(String(festival.address || ''), M, y + 12, {
      width: INNER,
      height: 34,
      ellipsis: true,
    });

    // QR
    const QR_SIZE = 134;
    const qrX = (W - QR_SIZE) / 2;
    const qrY = 380;
    doc.image(qrPng, qrX, qrY, { width: QR_SIZE, height: QR_SIZE });
    doc
      .lineWidth(1)
      .strokeColor(DARK)
      .rect(qrX - 6, qrY - 6, QR_SIZE + 12, QR_SIZE + 12)
      .stroke();

    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(9)
      .text('Show this QR code at the entry gate', M, qrY + QR_SIZE + 13, {
        width: INNER,
        align: 'center',
      });

    // Dashed divider
    y = 543;
    doc.save();
    doc.moveTo(M, y).lineTo(W - M, y).lineWidth(1).dash(4, { space: 4 }).strokeColor(LINE).stroke().undash();
    doc.restore();

    // Footer
    doc
      .fillColor(DARK)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('Valid for ONE entry only', M, 552, { width: INNER, align: 'center' });
    doc
      .fillColor(MUTED)
      .font('Helvetica')
      .fontSize(8)
      .text('This QR code will not work after the first scan at the gate.', M, 565, {
        width: INNER,
        align: 'center',
      });

    doc.end();
  });
}

module.exports = {
  QR_PREFIX,
  QR_RE,
  signPayload,
  qrTextFor,
  parseQr,
  formatDate,
  formatTime,
  makeQrPng,
  buildTicketPdf,
};
