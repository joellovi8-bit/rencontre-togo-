// Remplit une base À PART avec une activité inventée, pour voir le tableau de bord vivant.
// Usage : DATA_DIR=data/demo-admin node scripts/demo-activite.js
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { yearsAgo } from '../src/util.js';

if (config.production || !process.env.DATA_DIR) throw new Error('À lancer seulement sur un PC, avec un DATA_DIR séparé.');
const db = openDb(config.dataDir);
if (!db.get("SELECT 1 FROM users WHERE role = 'admin'")) throw new Error('Lancez d’abord scripts/seed.js avec le même DATA_DIR.');
if (db.get("SELECT 1 FROM users WHERE phone LIKE '+2289100%'")) throw new Error('Activité déjà ajoutée.');
let seed = 7;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
const pick = (list) => list[rnd(list.length)];
const women = ['Ama', 'Dzifa', 'Enyonam', 'Mawuena', 'Sika', 'Yawa', 'Pyalo', 'Rachida'], men = ['Edem', 'Koffi', 'Mensah', 'Selom', 'Tchaa', 'Folly', 'Essowè', 'Ibrahim'];
const cities = ['Lomé', 'Lomé', 'Lomé', 'Lomé', 'Agoè-Nyivé', 'Kara', 'Sokodé', 'Kpalimé', 'Atakpamé', 'Diaspora', 'Diaspora'];
const now = Date.now();
const ids = { femme: [], homme: [] };
let count = 0;
db.tx(() => {
  for (let d = 120; d >= 0; d -= 1) {
    const at = () => now - d * 864e5 - rnd(6) * 36e5;
    const growth = 1 + (120 - d) / 40 + (new Date(now - d * 864e5).getUTCDay() % 6 === 0 ? 1.5 : 0);
    for (let i = rnd(growth * 2); i > 0; i -= 1) {
      const gender = rnd(5) < 2 ? 'femme' : 'homme';
      const t = at();
      const seen = Math.min(now, t + rnd(d + 1) * 864e5);
      const { lastInsertRowid } = db.run(`INSERT INTO users (phone, password_hash, name, birthdate, gender, seeking, city, intent, created_at, last_seen, phone_verified_at, premium_until)
        VALUES (?, 'aucun', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, `+2289100${String(count += 1).padStart(4, '0')}`, pick(gender === 'femme' ? women : men), yearsAgo(20 + rnd(25)), gender,
      gender === 'femme' ? 'homme' : 'femme', pick(cities), pick(['mariage', 'serieux', 'amitie']), t, seen, rnd(5) ? t : null, rnd(9) ? 0 : now + rnd(30) * 864e5);
      ids[gender].push(Number(lastInsertRowid));
      if (!rnd(8)) db.run("INSERT INTO payments (user_id, reference, plan, amount, provider, status, created_at, paid_at) VALUES (?, ?, 'mois', 1500, 'exemple', 'paid', ?, ?)", lastInsertRowid, `EX-${count}`, t, t);
    }
    for (let i = rnd(growth); i > 0 && ids.femme.length && ids.homme.length; i -= 1) {
      const [x, y] = [pick(ids.femme), pick(ids.homme)].sort((p, q) => p - q);
      if (db.get('SELECT 1 FROM matches WHERE a_id = ? AND b_id = ?', x, y)) continue;
      const m = db.run('INSERT INTO matches (a_id, b_id, created_at) VALUES (?, ?, ?)', x, y, at()).lastInsertRowid;
      for (let k = rnd(9); k > 0; k -= 1) db.run('INSERT INTO messages (match_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)', m, k % 2 ? x : y, 'Bonjour, comment vas-tu ?', at());
    }
  }
  const msg = db.get('SELECT m.*, x.a_id, x.b_id FROM messages m JOIN matches x ON x.id = m.match_id ORDER BY m.id DESC LIMIT 1');
  db.run("UPDATE messages SET body = 'Envoie-moi 20 000 F par Mobile Money et je viens te voir.' WHERE id = ?", msg.id);
  db.run("INSERT INTO reports (reporter_id, reported_id, reason, details, created_at, message_id) VALUES (?, ?, 'argent', 'Demande de l’argent dès le premier jour.', ?, ?)", msg.sender_id === msg.a_id ? msg.b_id : msg.a_id, msg.sender_id, now, msg.id);
  db.run("INSERT INTO reports (reporter_id, reported_id, reason, created_at) VALUES (?, ?, 'faux', ?)", ids.femme[0], ids.homme[1], now - 36e5);
  db.run("UPDATE photos SET status = 'pending' WHERE user_id IN (SELECT id FROM users WHERE name IN ('Afi', 'Yao', 'Essi'))");
});
console.log(`${count} membres inventés ajoutés dans ${config.dataDir}.`);
db.close();
