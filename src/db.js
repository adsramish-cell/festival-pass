const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// Festival details — Admin inhe app se badal sakta hai.
// price = per person ticket price (₹).
const DEFAULT_FESTIVAL = {
  name: 'D. J. Amusement Present Titanic 2027 Festival',
  address: 'Irwin Christian Ground, Kolhapur, Maharashtra',
  price: 100,
};

// Default logins (fresh DB par pehli baar ban jaate hain).
// Hosting par ADMIN_PASSWORD / GUARD_PASSWORD env vars se set kar sakte hain
// (taaki public site par default password na rahe).
const DEFAULT_USERS = {
  admin: { password: process.env.ADMIN_PASSWORD || 'admin123', role: 'admin' },
  guard: { password: process.env.GUARD_PASSWORD || 'guard123', role: 'guard' },
};

let db = null;

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, user) {
  if (!user || !user.salt || !user.hash) return false;
  const { hash } = hashPassword(password, user.salt);
  const a = Buffer.from(hash, 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function localDateStr(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function localTimeStr(d) {
  return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
}

// Purani DB file ko naye format me le aata hai (naam hata, quantities add, date/time auto).
function migrate(dbObj) {
  let changed = false;

  // Festival: sirf name, address, per-person price
  const f = dbObj.festival || {};
  const cleanFestival = {
    name: typeof f.name === 'string' && f.name.trim() ? f.name : DEFAULT_FESTIVAL.name,
    address: typeof f.address === 'string' && f.address.trim() ? f.address : DEFAULT_FESTIVAL.address,
    price: Number.isInteger(Number(f.price)) && Number(f.price) >= 0 ? Number(f.price) : DEFAULT_FESTIVAL.price,
  };
  if (
    !dbObj.festival ||
    dbObj.festival.date !== undefined ||
    dbObj.festival.time !== undefined ||
    dbObj.festival.name !== cleanFestival.name ||
    dbObj.festival.address !== cleanFestival.address ||
    dbObj.festival.price !== cleanFestival.price
  ) {
    changed = true;
  }
  dbObj.festival = cleanFestival;

  if (!Array.isArray(dbObj.tickets)) {
    dbObj.tickets = [];
    changed = true;
  }
  if (!dbObj.sessions) {
    dbObj.sessions = {};
    changed = true;
  }
  if (!dbObj.counters) {
    dbObj.counters = { ticket: 0 };
    changed = true;
  }
  if (!dbObj.secret) {
    dbObj.secret = crypto.randomBytes(32).toString('hex');
    changed = true;
  }
  if (!dbObj.users) {
    dbObj.users = {};
    changed = true;
  }

  for (const t of dbObj.tickets) {
    if (t.name !== undefined) {
      delete t.name;
      changed = true;
    }
    // Bahut purane ticket me quantity fields nahi honge → 1 male maan lete hain
    if (!Number.isInteger(t.male) || !Number.isInteger(t.female) || !Number.isInteger(t.children)) {
      t.male = 1;
      t.female = 0;
      t.children = 0;
      changed = true;
    }
    if (!Number.isInteger(t.rate)) {
      t.rate = Number.isInteger(t.price) ? t.price : dbObj.festival.price;
      changed = true;
    }
    if (!Number.isInteger(t.price)) {
      t.price = t.rate * (t.male + t.female + t.children);
      changed = true;
    }
    if (!Number.isInteger(t.totalPersons)) {
      t.totalPersons = t.male + t.female + t.children;
      changed = true;
    }
    // Date/time ticket banate waqt ke (auto) — purane ticket ke liye createdAt se nikaal lete hain
    if (!t.date || !t.time) {
      const d = t.createdAt ? new Date(t.createdAt) : new Date();
      const valid = !Number.isNaN(d.getTime()) ? d : new Date();
      t.date = localDateStr(valid);
      t.time = localTimeStr(valid);
      changed = true;
    }
    // Purane festival snapshot me date/time/price ho sakte hain → sirf naam/address rakhein
    if (t.festival && (t.festival.date !== undefined || t.festival.time !== undefined || t.festival.price !== undefined)) {
      t.festival = { name: t.festival.name, address: t.festival.address };
      changed = true;
    }
  }

  return changed;
}

function loadDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
    if (migrate(db)) saveDb();
    return db;
  }

  db = {
    festival: { ...DEFAULT_FESTIVAL },
    secret: crypto.randomBytes(32).toString('hex'),
    users: {},
    sessions: {},
    tickets: [],
    counters: { ticket: 0 },
  };
  for (const [username, info] of Object.entries(DEFAULT_USERS)) {
    const { salt, hash } = hashPassword(info.password);
    db.users[username] = { salt, hash, role: info.role };
  }
  saveDb();
  return db;
}

function saveDb() {
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
  fs.renameSync(tmp, DB_FILE);
}

function getDb() {
  return db;
}

module.exports = {
  loadDb,
  saveDb,
  getDb,
  hashPassword,
  verifyPassword,
  DB_FILE,
  DEFAULT_FESTIVAL,
  DEFAULT_USERS,
  localDateStr,
  localTimeStr,
};
