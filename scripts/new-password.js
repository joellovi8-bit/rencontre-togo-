// Donne un mot de passe provisoire à un membre : npm run new-password -- 90000000
import { randomInt } from 'node:crypto';
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { normalizePhone } from '../src/util.js';

const phone = normalizePhone(process.argv[2]);
const db = openDb(config.dataDir);
const user = phone && db.get('SELECT id FROM users WHERE phone = ?', phone);
if (user) {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const password = Array.from({ length: 12 }, () => letters[randomInt(letters.length)]).join('');
  const hash = await hashPassword(password);
  db.tx(() => {
    db.run('UPDATE users SET password_hash = ? WHERE id = ?', hash, user.id);
    db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
  });
  console.log(`Nouveau mot de passe pour ${phone} : ${password}`);
} else {
  console.log('Aucun compte avec ce numéro.');
  process.exitCode = 1;
}
db.close();
