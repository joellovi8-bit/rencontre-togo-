// Administration du site : tableau de bord, membres, photos, signalements, paiements.
import * as views from './admin-views.js';

const DAY = 864e5;
const PER_PAGE = 25;
export const PERIODS = { 7: '7 jours', 30: '30 jours', 90: '90 jours' };

// Chaque mesure : une date et une valeur par ligne. Le Togo est à l'heure UTC : un jour = 86 400 000 ms.
export const MEASURES = {
  inscriptions: { label: 'Inscriptions', from: "users WHERE role = 'member'", at: 'created_at', value: 'COUNT(*)' },
  rencontres: { label: 'Matchs', from: 'matches WHERE 1 = 1', at: 'created_at', value: 'COUNT(*)' },
  messages: { label: 'Messages envoyés', from: 'messages WHERE 1 = 1', at: 'created_at', value: 'COUNT(*)' },
  ventes: { label: 'Ventes Premium', from: "payments WHERE status = 'paid' AND provider != 'demo'", at: 'paid_at', value: 'SUM(amount)', money: true },
};

/** Valeurs jour par jour de la période, et total de la période précédente. */
export function series(db, key, days, now = Date.now()) {
  const m = MEASURES[key];
  const today = Math.floor(now / DAY);
  const first = today - days + 1;
  const rows = db.all(`SELECT CAST(${m.at} / 86400000 AS INTEGER) AS d, ${m.value} AS n FROM ${m.from} AND ${m.at} >= ? GROUP BY d`, (first - days) * DAY);
  const byDay = new Map(rows.map((r) => [r.d, r.n]));
  const points = Array.from({ length: days }, (_, i) => ({ at: (first + i) * DAY, n: byDay.get(first + i) ?? 0 }));
  let previous = 0;
  for (let d = first - days; d < first; d += 1) previous += byDay.get(d) ?? 0;
  return { key, label: m.label, money: Boolean(m.money), points, previous, total: points.reduce((sum, p) => sum + p.n, 0) };
}

/** Prévient les administrateurs. Le nom du membre n'apparaît pas sur l'écran verrouillé. */
export function notifyAdmins(db, push, message) {
  for (const a of db.all("SELECT id FROM users WHERE role = 'admin' AND status = 'active'")) push.send(a.id, message);
}

export function registerAdmin(app, { db, admin, page, notFound, id, field, deletePhoto, sendImage, push }) {
  const n = (sql, ...args) => db.get(sql, ...args).n;
  const PHOTO = "(SELECT p.id FROM photos p WHERE p.user_id = u.id ORDER BY p.status, p.id LIMIT 1) AS photo_id";
  const ROW = `u.id, u.name, u.phone, u.birthdate, u.gender, u.city, u.status, u.premium_until, u.phone_verified_at, u.created_at, u.last_seen, ${PHOTO}`;
  const waiting = () => ({
    photos: n("SELECT COUNT(*) n FROM photos WHERE status = 'pending'"),
    reports: n("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
  });
  const show = (req, res, title, body, extra = {}) => page(req, res, title, body, { admin: { ...waiting(), ...extra } });
  // Retour à la page d'où vient l'action, seulement à l'intérieur de l'administration.
  const back = (req, res, fallback) => {
    const url = field(req, 'retour', 300);
    res.redirect(303, /^\/admin(?:[/?][\w/?=&%.+-]*)?$/.test(url) ? url : fallback);
  };
  const query = (req, name) => (typeof req.query[name] === 'string' ? req.query[name].trim().slice(0, 60) : '');
  const pageOf = (req, total) => {
    const pages = Math.max(1, Math.ceil(total / PER_PAGE));
    return { current: Math.min(pages, Math.max(1, id(query(req, 'page')))), pages };
  };

  app.get('/admin', admin, (req, res) => {
    const now = Date.now();
    const days = Object.hasOwn(PERIODS, query(req, 'jours')) ? Number(query(req, 'jours')) : 30;
    const measure = Object.hasOwn(MEASURES, query(req, 'mesure')) ? query(req, 'mesure') : 'inscriptions';
    const members = "FROM users WHERE role = 'member'";
    show(req, res, 'Accueil', views.home({
      days, measure, waiting: waiting(),
      all: Object.keys(MEASURES).map((key) => series(db, key, days, now)),
      now: [
        ['Membres', n(`SELECT COUNT(*) n ${members}`), '/admin/membres'],
        ['En ligne', n(`SELECT COUNT(*) n ${members} AND last_seen > ?`, now - 10 * 60e3), null],
        ['Actifs sur 7 jours', n(`SELECT COUNT(*) n ${members} AND last_seen > ?`, now - 7 * DAY), null],
        ['Abonnés Premium', n(`SELECT COUNT(*) n ${members} AND premium_until > ?`, now), '/admin/membres?filtre=premium'],
      ],
      cities: db.all(`SELECT city AS label, COUNT(*) AS n ${members} GROUP BY city ORDER BY n DESC, city LIMIT 6`),
      genders: db.all(`SELECT gender AS label, COUNT(*) AS n ${members} GROUP BY gender ORDER BY gender`),
      latest: db.all(`SELECT ${ROW} FROM users u WHERE u.role = 'member' ORDER BY u.id DESC LIMIT 6`),
    }));
  });

  // ---------- Membres ----------
  const FILTERS = {
    tous: '1 = 1', premium: 'u.premium_until > :now', verifier: 'u.phone_verified_at IS NULL',
    suspendus: "u.status = 'suspended'", signales: "EXISTS (SELECT 1 FROM reports r WHERE r.reported_id = u.id)",
  };
  app.get('/admin/membres', admin, (req, res) => {
    const q = query(req, 'q');
    const filter = Object.hasOwn(FILTERS, query(req, 'filtre')) ? query(req, 'filtre') : 'tous';
    const args = {};
    const where = ["u.role = 'member'", FILTERS[filter]];
    if (filter === 'premium') args.now = Date.now();
    if (q) {
      args.name = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
      const digits = q.replace(/\D/g, '');
      if (digits.length >= 3) args.phone = `%${digits}%`;
      where.push(`(u.name LIKE :name ESCAPE '\\' OR u.city LIKE :name ESCAPE '\\'${args.phone ? ' OR u.phone LIKE :phone' : ''})`);
    }
    const from = `FROM users u WHERE ${where.join(' AND ')}`;
    const total = n(`SELECT COUNT(*) n ${from}`, args);
    const pager = pageOf(req, total);
    const members = db.all(`SELECT ${ROW} ${from} ORDER BY u.id DESC LIMIT ${PER_PAGE} OFFSET ${(pager.current - 1) * PER_PAGE}`, args);
    show(req, res, 'Membres', views.members({ members, total, pager, filter, q }), { q });
  });
  app.get('/admin/membres/:id', admin, (req, res) => {
    const user = db.get(`SELECT ${ROW}, u.seeking, u.intent, u.bio, u.height, u.religion, u.children, u.education, u.job, u.languages, u.interests
      FROM users u WHERE u.id = ? AND u.role = 'member'`, id(req.params.id));
    if (!user) return notFound(req, res);
    show(req, res, user.name, views.member({
      user,
      photos: db.all('SELECT id, status FROM photos WHERE user_id = ? ORDER BY id', user.id),
      answers: db.all('SELECT question, answer FROM answers WHERE user_id = ? ORDER BY position', user.id),
      reports: reports('r.reported_id = ?', user.id),
      payments: db.all('SELECT * FROM payments WHERE user_id = ? ORDER BY id DESC LIMIT 20', user.id),
      activity: [
        ['J’aime envoyés', n("SELECT COUNT(*) n FROM swipes WHERE from_id = ? AND kind = 'like'", user.id)],
        ['J’aime reçus', n("SELECT COUNT(*) n FROM swipes WHERE to_id = ? AND kind = 'like'", user.id)],
        ['Matchs', n('SELECT COUNT(*) n FROM matches WHERE a_id = :u OR b_id = :u', { u: user.id })],
        ['Messages envoyés', n('SELECT COUNT(*) n FROM messages WHERE sender_id = ?', user.id)],
        ['Bloqué par', n('SELECT COUNT(*) n FROM blocks WHERE blocked_id = ?', user.id)],
      ],
    }));
  });
  app.post('/admin/membres/:id/statut', admin, (req, res) => {
    const status = field(req, 'status');
    const userId = id(req.params.id);
    if (['active', 'suspended'].includes(status)) {
      db.run("UPDATE users SET status = ? WHERE id = ? AND role = 'member'", status, userId);
      if (status === 'suspended') db.run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE id = ? AND role = 'member')", userId);
    }
    back(req, res, '/admin/membres');
  });

  // ---------- Photos ----------
  app.get('/admin/photos', admin, (req, res) => show(req, res, 'Photos à vérifier', views.photos({
    photos: db.all(`SELECT p.id, p.created_at, u.id AS user_id, u.name, u.birthdate, u.city FROM photos p JOIN users u ON u.id = p.user_id
      WHERE p.status = 'pending' ORDER BY p.id LIMIT 60`),
  })));
  app.post('/admin/photos/:id', admin, (req, res) => {
    const photo = db.get('SELECT * FROM photos WHERE id = ?', id(req.params.id));
    const action = field(req, 'action');
    if (photo?.status === 'pending' && action === 'approve') db.run("UPDATE photos SET status = 'approved' WHERE id = ?", photo.id);
    if (photo?.status === 'pending' && action === 'reject') deletePhoto(photo);
    if (photo?.status === 'approved' && action === 'remove') deletePhoto(photo);
    back(req, res, '/admin/photos');
  });

  // ---------- Signalements ----------
  // L'équipe ne voit que le message signalé, jamais le reste de la conversation.
  const reports = (where, ...args) => db.all(`SELECT r.*, u.name, u.status AS user_status, ${PHOTO},
      (SELECT COUNT(*) FROM reports o WHERE o.reported_id = r.reported_id) AS total,
      w.name AS reporter, m.body AS message, m.image AS message_image
    FROM reports r JOIN users u ON u.id = r.reported_id LEFT JOIN users w ON w.id = r.reporter_id
    LEFT JOIN messages m ON m.id = r.message_id AND m.sender_id = r.reported_id
    WHERE ${where} ORDER BY r.id DESC LIMIT 100`, ...args);
  app.get('/admin/signalements', admin, (req, res) => {
    const closed = query(req, 'etat') === 'classes';
    show(req, res, 'Signalements', views.reports({ closed, items: reports('r.status = ?', closed ? 'closed' : 'open') }));
  });
  app.post('/admin/signalements/:id', admin, (req, res) => {
    db.run("UPDATE reports SET status = 'closed' WHERE id = ?", id(req.params.id));
    back(req, res, '/admin/signalements');
  });
  app.get('/admin/signalements/:id/photo', admin, (req, res) => {
    const m = db.get(`SELECT m.image FROM reports r JOIN messages m ON m.id = r.message_id AND m.sender_id = r.reported_id
      WHERE r.id = ? AND m.image IS NOT NULL`, id(req.params.id));
    if (!m) return res.status(404).end();
    sendImage(res, m.image);
  });

  // ---------- Paiements et réglages ----------
  app.get('/admin/paiements', admin, (req, res) => {
    const total = n('SELECT COUNT(*) n FROM payments');
    const pager = pageOf(req, total);
    show(req, res, 'Paiements', views.payments({
      total, pager,
      earned: n("SELECT COALESCE(SUM(amount), 0) n FROM payments WHERE status = 'paid' AND provider != 'demo'"),
      items: db.all(`SELECT p.*, u.name FROM payments p LEFT JOIN users u ON u.id = p.user_id ORDER BY p.id DESC LIMIT ${PER_PAGE} OFFSET ${(pager.current - 1) * PER_PAGE}`),
    }));
  });
  app.get('/admin/reglages', admin, (req, res) => show(req, res, 'Réglages', views.settings({ user: req.user, pushKey: push.publicKey })));
}
