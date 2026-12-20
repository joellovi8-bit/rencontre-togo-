import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(scrypt);
const SESSION_DAYS = 30;
export const COOKIE = 'rt_session';

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await scryptAsync(password, salt, 32);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function checkPassword(password, stored) {
  const [salt, key] = stored.split(':');
  const actual = await scryptAsync(password, Buffer.from(salt, 'hex'), 32);
  return timingSafeEqual(actual, Buffer.from(key, 'hex'));
}

// Seule l'empreinte du jeton est en base : une fuite de la base n'ouvre aucune session.
const hashToken = (token) => createHash('sha256').update(token).digest('hex');

export function createSession(db, userId) {
  const token = randomBytes(32).toString('hex');
  db.run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  db.run('INSERT INTO sessions VALUES (?, ?, ?)', hashToken(token), userId, Date.now() + SESSION_DAYS * 864e5);
  return { token, maxAge: SESSION_DAYS * 864e5 };
}

export function readToken(req) {
  return (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`))?.[1];
}

export function sessionUser(db, token) {
  if (!token) return null;
  return db.get(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'`,
    hashToken(token), Date.now(),
  ) || null;
}

export function destroySession(db, token) {
  if (token) db.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
}

/** Entrée du site pendant l'essai. Changer le mot de passe du site ferme tous les accès. */
export const ACCESS_COOKIE = 'rt_acces';
const accessToken = (sitePassword) => createHash('sha256').update(`acces:${sitePassword}`).digest('hex');
const same = (a, b) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
export const hasAccess = (req, sitePassword) => same(
  (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${ACCESS_COOKIE}=([a-f0-9]{64})`))?.[1] ?? '', accessToken(sitePassword));
export const openAccess = (input, sitePassword) => (same(input, sitePassword) ? accessToken(sitePassword) : null);

/** Compteur d'essais en mémoire (suffisant pour un seul serveur). */
export function rateLimiter(max, windowMs) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    if (hits.size > 10000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
    const entry = hits.get(key);
    if (!entry || entry.reset < now) {
      hits.set(key, { count: 1, reset: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= max;
  };
}
