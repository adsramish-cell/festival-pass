/*
 * Username ka password badalne ke liye:
 *   node scripts/set-password.js admin nayaPassword
 *   node scripts/set-password.js guard nayaPassword
 * Server ko restart karna zaroori hai (Ctrl+C phir npm start).
 */
const { loadDb, saveDb, hashPassword } = require('../src/db');

const username = process.argv[2];
const password = process.argv[3];
const db = loadDb();

if (!username || !password) {
  console.log('Use: node scripts/set-password.js <username> <newPassword>');
  console.log('Available users:', Object.keys(db.users).join(', '));
  process.exit(1);
}
if (!db.users[username]) {
  console.error('User nahi mila:', username, '| Available:', Object.keys(db.users).join(', '));
  process.exit(1);
}
if (password.length < 6) {
  console.error('Password kam se kam 6 character ka rakhein.');
  process.exit(1);
}

const { salt, hash } = hashPassword(password);
db.users[username].salt = salt;
db.users[username].hash = hash;

// Us user ke purane sessions hata dein
for (const [token, session] of Object.entries(db.sessions)) {
  if (session && session.username === username) delete db.sessions[token];
}

saveDb();
console.log('✅', username, 'ka password badal gaya. Ab server restart karein.');
