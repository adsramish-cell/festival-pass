const path = require('path');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { loadDb, saveDb, getDb, verifyPassword, localDateStr, localTimeStr } = require('./src/db');
const { qrTextFor, parseQr, makeQrPng, buildTicketPdf } = require('./src/tickets');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_MS = 30 * 24 * 60 * 60 * 1000; // 30 din

loadDb();
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// API responses kabhi browser cache se na aayein
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

// ---------- Helpers ----------

function normalizeMobile(raw) {
  let digits = String(raw == null ? '' : raw).replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  return /^\d{10}$/.test(digits) ? digits : null;
}

function cleanText(value, maxLen) {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

// Quantity (Male/Female/Children): 0 ya usse zyada poora number
function parseCount(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 0 || n > 500) return null;
  return n;
}

function publicTicket(t) {
  return {
    qrId: t.qrId,
    ticketNo: t.ticketNo,
    mobile: t.mobile,
    male: t.male,
    female: t.female,
    children: t.children,
    totalPersons: t.totalPersons,
    rate: t.rate,
    price: t.price,
    status: t.status,
    createdAt: t.createdAt,
    usedAt: t.usedAt || null,
    usedBy: t.usedBy || null,
  };
}

function pickupTicket(t) {
  return {
    id: t.qrId,
    ticketNo: t.ticketNo,
    male: t.male,
    female: t.female,
    children: t.children,
    totalPersons: t.totalPersons,
    rate: t.rate,
    price: t.price,
    date: t.date,
    time: t.time,
    status: t.status,
    createdAt: t.createdAt,
    usedAt: t.usedAt || null,
  };
}

function getToken(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7).trim() : '';
}

function auth(requiredRole) {
  return (req, res, next) => {
    const db = getDb();
    const token = getToken(req);
    const session = token ? db.sessions[token] : null;
    if (!session || session.expiresAt < Date.now()) {
      if (session) {
        delete db.sessions[token];
        saveDb();
      }
      return res.status(401).json({ error: 'Pehle login karein' });
    }
    if (requiredRole && session.role !== requiredRole) {
      return res.status(403).json({ error: 'Aapko iska permission nahi hai' });
    }
    req.session = session;
    req.token = token;
    next();
  };
}

// ---------- Auth ----------

app.post('/api/login', (req, res) => {
  const db = getDb();
  const username = cleanText(req.body && req.body.username, 40);
  const password = typeof (req.body && req.body.password) === 'string' ? req.body.password : '';
  const user = db.users[username];
  if (!user || !verifyPassword(password, user)) {
    return res.status(401).json({ error: 'Username ya password galat hai' });
  }

  // Purane expire ho chuke sessions saaf karein
  const now = Date.now();
  for (const [t, s] of Object.entries(db.sessions)) {
    if (!s || s.expiresAt < now) delete db.sessions[t];
  }

  const token = crypto.randomBytes(32).toString('hex');
  db.sessions[token] = { username, role: user.role, expiresAt: now + SESSION_MS };
  saveDb();
  res.json({ token, username, role: user.role });
});

app.post('/api/logout', auth(null), (req, res) => {
  const db = getDb();
  delete db.sessions[req.token];
  saveDb();
  res.json({ ok: true });
});

// ---------- Festival ----------

app.get('/api/festival', (req, res) => {
  res.json({ festival: getDb().festival });
});

// Is computer ke LAN/Wi-Fi addresses (taaki phone same Wi-Fi par /pickup khol sake)
app.get('/api/host-info', (req, res) => {
  const ips = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) ips.push(iface.address);
    }
  }
  const rank = (ip) => {
    if (ip.startsWith('192.168.')) return 0;
    if (ip.startsWith('10.')) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
    return 3;
  };
  ips.sort((a, b) => rank(a) - rank(b));
  res.json({ ips, port: PORT });
});

app.put('/api/admin/festival', auth('admin'), (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const name = cleanText(body.name, 80);
  const address = cleanText(body.address, 200);
  const price = Number(body.price);

  if (name.length < 2) return res.status(400).json({ error: 'Festival ka naam thik se daalein' });
  if (address.length < 2) return res.status(400).json({ error: 'Address thik se daalein' });
  if (!Number.isInteger(price) || price < 0 || price > 10000000) {
    return res.status(400).json({ error: 'Per person ticket price 0 ya usse zyada poora number hona chahiye' });
  }

  db.festival = { name, address, price };
  saveDb();
  res.json({ festival: db.festival });
});

// ---------- Admin: tickets ----------

app.post('/api/admin/tickets', auth('admin'), (req, res) => {
  const db = getDb();
  const body = req.body || {};
  const mobile = normalizeMobile(body.mobile);
  const male = parseCount(body.male);
  const female = parseCount(body.female);
  const children = parseCount(body.children);

  if (!mobile) return res.status(400).json({ error: 'Mobile number 10 digit ka hona chahiye' });
  if (male === null || female === null || children === null) {
    return res.status(400).json({ error: 'Male, Female, Children ki ginti 0 ya usse zyada poori sankhya me daalein' });
  }
  const totalPersons = male + female + children;
  if (totalPersons < 1) {
    return res.status(400).json({ error: 'Kam se kam 1 log ki ticket honi chahiye (Male/Female/Children me se koi ek)' });
  }
  if (totalPersons > 500) {
    return res.status(400).json({ error: 'Ek ticket par 500 se zyada log nahi ho sakte' });
  }

  const now = new Date();
  db.counters.ticket = (db.counters.ticket || 0) + 1;
  const ticket = {
    qrId: crypto.randomBytes(8).toString('hex').toUpperCase(),
    ticketNo: 'TKT-' + String(db.counters.ticket).padStart(4, '0'),
    mobile,
    male,
    female,
    children,
    totalPersons,
    rate: db.festival.price,
    price: db.festival.price * totalPersons,
    // Ticket banate waqt ki festival details (baad me admin badle to purane ticket par asar na pade)
    festival: {
      name: db.festival.name,
      address: db.festival.address,
    },
    // Date/time auto — ticket banate waqt ka current date/time
    date: localDateStr(now),
    time: localTimeStr(now),
    status: 'unused',
    createdAt: now.toISOString(),
    usedAt: null,
    usedBy: null,
  };
  db.tickets.push(ticket);
  saveDb();
  res.status(201).json({ ticket: publicTicket(ticket) });
});

app.get('/api/admin/tickets', auth('admin'), (req, res) => {
  const db = getDb();
  const tickets = [...db.tickets]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(publicTicket);
  const used = db.tickets.filter((t) => t.status === 'used').length;
  res.json({
    festival: db.festival,
    tickets,
    stats: { total: db.tickets.length, used, unused: db.tickets.length - used },
  });
});

// ---------- Guard ----------

// Guard ko offline verification ke liye signing secret milta hai (login ke baad).
app.post('/api/guard/offline-key', auth('guard'), (req, res) => {
  res.json({ secret: getDb().secret });
});

// Guard ke phone par pehle se verified/used tickets ki list
app.get('/api/guard/used', auth('guard'), (req, res) => {
  res.json({
    usedIds: getDb()
      .tickets.filter((t) => t.status === 'used')
      .map((t) => t.qrId),
  });
});

// Online QR verification (entry allow karke ticket ko used mark karta hai)
app.post('/api/guard/verify', auth('guard'), (req, res) => {
  const db = getDb();
  const qr = typeof (req.body && req.body.qr) === 'string' ? req.body.qr : '';
  const parsed = parseQr(qr, db.secret);
  if (!parsed) return res.json({ result: 'invalid' });

  const ticket = db.tickets.find((t) => t.qrId === parsed.qrId && t.ticketNo === parsed.ticketNo);
  if (!ticket) return res.json({ result: 'invalid' });

  if (ticket.status === 'used') {
    return res.json({ result: 'used', ticket: publicTicket(ticket), usedAt: ticket.usedAt });
  }

  ticket.status = 'used';
  ticket.usedAt = new Date().toISOString();
  ticket.usedBy = req.session.username;
  saveDb();
  res.json({ result: 'allowed', ticket: publicTicket(ticket), usedAt: ticket.usedAt });
});

// Offline guard ne jo tickets use kiye, unhe server par sync karta hai
app.post('/api/guard/sync', auth('guard'), (req, res) => {
  const db = getDb();
  const incoming = Array.isArray(req.body && req.body.usedIds) ? req.body.usedIds.slice(0, 1000) : [];
  const now = new Date().toISOString();
  let changed = false;

  for (const qrId of incoming) {
    if (typeof qrId !== 'string') continue;
    const ticket = db.tickets.find((t) => t.qrId === qrId);
    if (ticket && ticket.status !== 'used') {
      ticket.status = 'used';
      ticket.usedAt = now;
      ticket.usedBy = req.session.username + ' (offline sync)';
      changed = true;
    }
  }
  if (changed) saveDb();

  res.json({
    usedIds: db.tickets.filter((t) => t.status === 'used').map((t) => t.qrId),
  });
});

// ---------- Ticket pickup (user ka phone) ----------

app.get('/api/pickup', (req, res) => {
  const mobile = normalizeMobile(req.query.mobile);
  if (!mobile) return res.status(400).json({ error: 'Sahi 10 digit mobile number daalein' });
  const db = getDb();
  const tickets = db.tickets
    .filter((t) => t.mobile === mobile)
    .sort((a, b) => a.ticketNo.localeCompare(b.ticketNo))
    .map(pickupTicket);
  res.json({ festival: db.festival, tickets });
});

app.get('/api/pickup/ticket/:qrId/pdf', async (req, res) => {
  try {
    const mobile = normalizeMobile(req.query.mobile);
    const db = getDb();
    const ticket = mobile
      ? db.tickets.find((t) => t.qrId === req.params.qrId && t.mobile === mobile)
      : null;
    if (!ticket) return res.status(404).json({ error: 'Ticket nahi mili' });

    const festivalForTicket = ticket.festival || db.festival;
    const pdf = await buildTicketPdf(ticket, festivalForTicket, qrTextFor(ticket, db.secret));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="Ticket-${ticket.ticketNo}.pdf"`);
    res.setHeader('Content-Length', pdf.length);
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdf);
  } catch (err) {
    console.error('PDF error:', err);
    res.status(500).json({ error: 'Ticket PDF banane me dikkat aayi' });
  }
});

// ---------- QR image ----------

app.get('/api/qr', async (req, res) => {
  try {
    const text = typeof req.query.text === 'string' ? req.query.text : '';
    if (!text || text.length > 600) return res.status(400).json({ error: 'QR text galat hai' });
    const png = await makeQrPng(text, 720);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-store');
    res.send(png);
  } catch (err) {
    console.error('QR error:', err);
    res.status(500).json({ error: 'QR banane me dikkat aayi' });
  }
});

// ---------- Static frontend ----------

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  next();
});

app.get('/sw.js', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-cache');
  next();
});

app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route nahi mila' });
});

// JSON parse errors etc.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Galat data bheja gaya' });
  }
  console.error(err);
  res.status(500).json({ error: 'Server me kuch gadbad ho gayi' });
});

// ---------- Start ----------

app.listen(PORT, '0.0.0.0', () => {
  const lan = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) lan.push(iface.address);
    }
  }
  console.log('Festival Entry Pass server chal raha hai:');
  console.log(`  Is computer par : http://localhost:${PORT}`);
  for (const ip of lan) console.log(`  Wi-Fi/LAN par   : http://${ip}:${PORT}`);
  console.log('');
  console.log('Pages:');
  console.log(`  Admin (Counter) : http://localhost:${PORT}/admin`);
  console.log(`  Guard (Gate)    : http://localhost:${PORT}/guard`);
  console.log(`  Ticket Pickup   : http://localhost:${PORT}/pickup`);
});
