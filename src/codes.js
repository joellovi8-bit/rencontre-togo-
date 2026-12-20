import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
const DAY = 864e5;

const digest = (salt, code) => createHash('sha256').update(`${salt}:${code}`).digest();

/**
 * Crée un code à 6 chiffres et l'envoie. `purpose` vaut 'verify' ou 'reset'.
 * Renvoie { code } si le SMS est parti, sinon { error } :
 * 'attente' (moins d'une minute), 'limite' (trop de SMS), 'envoi' (panne).
 * Chaque SMS coûte de l'argent : les limites sont en base et survivent
 * à un redémarrage.
 */
export async function sendCode(db, config, sendSms, phone, purpose) {
  const now = Date.now();
  db.run('DELETE FROM codes WHERE expires_at < ?', now);
  db.run('DELETE FROM sms_log WHERE created_at < ?', now - 2 * DAY);

  const mine = db.get(
    'SELECT COUNT(*) n, MAX(created_at) last FROM sms_log WHERE phone = ? AND purpose = ? AND created_at > ?',
    phone, purpose, now - DAY,
  );
  if (mine.last && now - mine.last < RESEND_SECONDS * 1000) return { error: 'attente' };
  const all = db.get('SELECT COUNT(*) n FROM sms_log WHERE created_at > ?', now - DAY).n;
  if (mine.n >= config.smsPerNumberPerDay) return { error: 'limite' };
  if (all >= config.smsPerDay) {
    console.error(`Limite de ${config.smsPerDay} SMS par jour atteinte.`);
    return { error: 'limite' };
  }

  const code = String(randomInt(0, 1e6)).padStart(6, '0');
  const salt = randomBytes(16).toString('hex');
  db.tx(() => {
    db.run('INSERT INTO sms_log (phone, purpose, created_at) VALUES (?, ?, ?)', phone, purpose, now);
    db.run(
      'INSERT OR REPLACE INTO codes (phone, purpose, salt, code_hash, attempts, expires_at) VALUES (?, ?, ?, ?, 0, ?)',
      phone, purpose, salt, digest(salt, code).toString('hex'), now + CODE_MINUTES * 60e3,
    );
  });
  try {
    await sendSms(phone, `${config.appName} : votre code est ${code}. Ne le donnez à personne.`);
  } catch (err) {
    console.error('SMS non envoyé :', err.message);
    return { error: 'envoi' };
  }
  return { code };
}

/** Vrai si le code est bon. Un code ne sert qu'une fois et accepte 5 essais. */
export function checkCode(db, phone, purpose, input) {
  const code = String(input ?? '').replace(/\s/g, '');
  const row = db.get(
    'UPDATE codes SET attempts = attempts + 1 WHERE phone = ? AND purpose = ? AND expires_at > ? AND attempts < ? RETURNING *',
    phone, purpose, Date.now(), MAX_ATTEMPTS,
  );
  if (!row || !timingSafeEqual(digest(row.salt, code), Buffer.from(row.code_hash, 'hex'))) return false;
  db.run('DELETE FROM codes WHERE phone = ? AND purpose = ?', phone, purpose);
  return true;
}
