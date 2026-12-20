import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { CITIES, DETAILS, INTENTS, INTERESTS, LANGUAGES, QUESTIONS, REPORT_REASONS } from './config.js';
import * as auth from './auth.js';
import * as views from './views.js';
import { ageOf, cleanJpeg, normalizePhone, yearsAgo } from './util.js';
import { checkCode, sendCode } from './codes.js';
import { smsSender } from './sms.js';
import { confirmPayment, createPayment } from './payments.js';
import { pushSender, validEndpoint } from './push.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const NOTICES = {
  bienvenue: 'Bienvenue ! Ajoutez une photo et répondez à trois questions : c’est ce que les autres liront en premier.',
  enregistre: 'Profil enregistré.',
  reponses: 'Vos réponses sont enregistrées.',
  photo: 'Photo reçue. Elle sera visible après vérification.',
  signale: 'Merci, votre signalement a été transmis. Cette personne est bloquée.',
  bloque: 'Cette personne est bloquée.',
  paye: 'Paiement confirmé. Premium est actif.',
  supprime: 'Votre compte a été supprimé.',
  verifier: 'Vérifiez votre numéro pour envoyer votre premier j’aime.',
  verifie: 'Votre numéro est vérifié. Vous pouvez envoyer des j’aime.',
  motdepasse: 'Votre mot de passe a été changé.',
  limite: 'Vous avez utilisé tous vos j’aime gratuits des dernières 24 heures.',
  superlimite: 'Vous avez utilisé vos super likes des dernières 24 heures.',
  premium: 'Cette fonction fait partie de Premium.',
  boost: 'Votre profil est mis en avant pendant 30 minutes.',
  boostattente: 'Un seul Boost par jour : réessayez demain.',
  options: 'Vos préférences sont enregistrées.',
};
const SMS_ERRORS = {
  attente: 'Un code vient d’être envoyé. Attendez une minute avant d’en demander un autre.',
  limite: 'Trop de codes demandés. Réessayez demain.',
  envoi: 'Le SMS n’a pas pu être envoyé. Réessayez plus tard.',
};
const BAD_CODE = 'Ce code est incorrect ou a expiré. Après 5 essais, demandez un nouveau code.';
const PHOTO = `(SELECT p.id FROM photos p WHERE p.user_id = u.id AND p.status = 'approved' ORDER BY p.id LIMIT 1) AS photo_id`;
const CARD = `u.id, u.name, u.birthdate, u.city, u.intent, u.bio, u.phone_verified_at, u.height, u.religion, u.children,
  u.education, u.job, u.languages, u.interests, u.last_seen, u.show_online, ${PHOTO}`;
const NOT_BLOCKED = `NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = u.id AND b.blocked_id = :me) OR (b.blocker_id = :me AND b.blocked_id = u.id))`;

export function createApp(db, config, sendSms = smsSender(config), push = pushSender(db, config)) {
  const app = express();
  const uploads = path.join(config.dataDir, 'uploads');
  const loginLimit = auth.rateLimiter(8, 15 * 60e3);
  const ipLimit = auth.rateLimiter(60, 15 * 60e3);
  const smsLimit = auth.rateLimiter(10, 60 * 60e3);
  const accessLimit = auth.rateLimiter(15, 15 * 60e3);
  const trial = Boolean(config.sitePassword);

  app.disable('x-powered-by');
  if (config.trustProxy) app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    if (config.production) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });
  if (config.sitePassword) app.use((req, res, next) => { res.set('X-Robots-Tag', 'noindex, nofollow'); next(); });
  app.get('/sante', (req, res) => { db.get('SELECT 1'); res.type('text').send('ok'); });
  app.use(express.static(PUBLIC, {
    maxAge: config.production ? '1d' : 0,
    // Le service worker doit être relu à chaque visite pour que les mises à jour arrivent.
    setHeaders: (res, file) => { if (file.endsWith('sw.js')) res.setHeader('Cache-Control', 'no-cache'); },
  }));

  // Anti-CSRF : une modification doit venir de notre propre site.
  app.use((req, res, next) => {
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    let sameHost = false;
    try { sameHost = new URL(req.get('origin')).host === req.get('host'); } catch { /* origine absente ou invalide */ }
    if (!sameHost) return fail(req, res, 403, 'Action refusée', 'Rechargez la page et réessayez.');
    next();
  });
  app.use(express.urlencoded({ extended: false, limit: '20kb' }));
  // Les pages de liste (centres d'intérêt, langues) envoient plusieurs valeurs sous le même nom.

  // Essai privé : rien n'est visible sans le mot de passe du site.
  if (config.sitePassword) {
    const gate = (res, status, error) => res.status(status).set('Cache-Control', 'no-store')
      .send(views.layout({ title: 'Accès réservé', gate: true, error }, views.gate()));
    app.post('/acces', (req, res) => {
      if (!accessLimit(req.ip)) return gate(res, 429, 'Trop d’essais. Réessayez dans 15 minutes.');
      const token = auth.openAccess(String(req.body?.password ?? '').trim().slice(0, 200), config.sitePassword);
      if (!token) return gate(res, 401, 'Ce mot de passe n’est pas le bon.');
      res.cookie(auth.ACCESS_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.production, maxAge: 60 * 864e5 });
      res.redirect(303, '/');
    });
    app.use((req, res, next) => (auth.hasAccess(req, config.sitePassword) ? next() : gate(res, 401)));
  }

  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.token = auth.readToken(req);
    req.user = auth.sessionUser(db, req.token);
    if (req.user && Date.now() - req.user.last_seen > 5 * 60e3) {
      db.run('UPDATE users SET last_seen = ? WHERE id = ?', Date.now(), req.user.id);
    }
    next();
  });

  // ---------- Outils ----------
  function page(req, res, title, body, extra = {}) {
    const unread = req.user
      ? db.get(`SELECT COUNT(*) n FROM messages m JOIN matches x ON x.id = m.match_id
          JOIN users u ON u.id = CASE WHEN x.a_id = :me THEN x.b_id ELSE x.a_id END
          WHERE (x.a_id = :me OR x.b_id = :me) AND m.sender_id != :me AND m.read_at IS NULL
          AND u.status = 'active' AND ${NOT_BLOCKED}`, { me: req.user.id }).n
      : 0;
    const key = String(req.query.info ?? '');
    const notice = Object.hasOwn(NOTICES, key) ? NOTICES[key] : null;
    res.send(views.layout({ title, trial, user: req.user, path: req.path, unread, notice, ...extra }, body));
  }
  function fail(req, res, status, title, text) {
    res.status(status);
    page(req, res, title, views.message(title, text));
  }
  const notFound = (req, res) => fail(req, res, 404, 'Page introuvable', 'Cette page n’existe pas ou n’est plus disponible.');
  const isPremium = (u) => u.premium_until > Date.now();
  const member = (req, res, next) => {
    if (!req.user) return res.redirect(303, '/connexion');
    if (req.user.role !== 'member') return res.redirect(303, '/admin');
    next();
  };
  const signedIn = (req, res, next) => (req.user ? next() : res.redirect(303, '/connexion'));
  const admin = (req, res, next) => (req.user?.role === 'admin' ? next() : notFound(req, res));
  const id = (v) => (/^\d{1,15}$/.test(v) ? Number(v) : 0);
  const field = (req, name, max = 200) => String(req.body?.[name] ?? '').trim().slice(0, max);

  const startSession = (res, userId) => {
    const { token, maxAge } = auth.createSession(db, userId);
    res.cookie(auth.COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: config.production, maxAge });
  };
  const likesLeft = (userId) => Math.max(0, config.freeLikesPerDay
    - db.get("SELECT COUNT(*) n FROM swipes WHERE from_id = ? AND kind = 'like' AND super = 0 AND created_at > ?", userId, Date.now() - 864e5).n);
  const superLeft = (u) => Math.max(0, config.superLikesPerDay[isPremium(u) ? 'premium' : 'free']
    - db.get('SELECT COUNT(*) n FROM swipes WHERE from_id = ? AND super = 1 AND created_at > ?', u.id, Date.now() - 864e5).n);
  const lastPass = (userId) => db.get("SELECT to_id FROM swipes WHERE from_id = ? AND kind = 'pass' AND created_at > ? ORDER BY created_at DESC LIMIT 1", userId, Date.now() - 864e5);
  const superLiked = (fromId, toId) => Boolean(db.get("SELECT 1 FROM swipes WHERE from_id = ? AND to_id = ? AND super = 1 AND kind = 'like'", fromId, toId));
  const isFavorite = (me, otherId) => Boolean(db.get('SELECT 1 FROM favorites WHERE user_id = ? AND fav_id = ?', me, otherId));
  const findMatch = (x, y) => db.get('SELECT * FROM matches WHERE a_id = ? AND b_id = ?', Math.min(x, y), Math.max(x, y));

  /** Un membre que `me` a le droit de voir : compatible des deux côtés, actif, non bloqué. */
  const visibleMember = (me, otherId) => db.get(
    `SELECT ${CARD} FROM users u WHERE u.id = :id AND u.id != :me AND u.status = 'active' AND u.role = 'member'
     AND u.gender = :seeking AND u.seeking = :gender AND ${NOT_BLOCKED}`,
    { id: otherId, me: me.id, seeking: me.seeking, gender: me.gender },
  );
  /** La conversation, si `me` y participe et que l'autre est toujours joignable. */
  function conversation(me, matchId) {
    const match = db.get('SELECT * FROM matches WHERE id = ? AND (a_id = ? OR b_id = ?)', matchId, me.id, me.id);
    const person = match && visibleMember(me, match.a_id === me.id ? match.b_id : match.a_id);
    return person ? { match, person } : null;
  }
  const answersOf = (userId) => db.all('SELECT question, answer FROM answers WHERE user_id = ? ORDER BY position', userId)
    .filter((a) => Object.hasOwn(QUESTIONS, a.question));
  const photosOf = (userId) => db.all("SELECT id FROM photos WHERE user_id = ? AND status = 'approved' ORDER BY id", userId);
  const likers = (me) => db.all(
    `SELECT ${CARD}, (SELECT a.question FROM answers a WHERE a.user_id = :me AND a.question = s.question) AS liked, s.super FROM swipes s JOIN users u ON u.id = s.from_id
     WHERE s.to_id = :me AND s.kind = 'like' AND u.status = 'active' AND ${NOT_BLOCKED}
     AND NOT EXISTS (SELECT 1 FROM swipes m WHERE m.from_id = :me AND m.to_id = u.id)
     ORDER BY s.super DESC, s.created_at DESC LIMIT 100`, { me: me.id });
  /** Membres visibles qui ont regardé mon profil ces 30 derniers jours. */
  const visitorsOf = (me) => db.all(`SELECT ${CARD}, v.visited_at FROM visits v JOIN users u ON u.id = v.visitor_id
    WHERE v.visited_id = :me AND v.visited_at > :since AND u.status = 'active' AND u.gender = :seeking AND u.seeking = :gender
    AND ${NOT_BLOCKED} ORDER BY v.visited_at DESC LIMIT 100`, { me: me.id, since: Date.now() - 30 * 864e5, seeking: me.seeking, gender: me.gender });
  const removeFiles = (photos) => photos.forEach((p) => fs.rmSync(path.join(uploads, p.filename), { force: true }));

  function readDetails(req) {
    const list = (name, allowed) => [...new Set([req.body?.[name] ?? []].flat().map(String))].filter((k) => Object.hasOwn(allowed, k));
    const pick = (name, allowed) => { const v = field(req, name); return Object.hasOwn(allowed, v) ? v : null; };
    const heightText = field(req, 'height', 3);
    const d = {
      height: heightText ? Number(heightText) : null,
      religion: pick('religion', DETAILS.religion.options),
      children: pick('children', DETAILS.children.options),
      education: pick('education', DETAILS.education.options),
      job: field(req, 'job', 60),
      languages: list('languages', LANGUAGES).join(','),
      interests: list('interests', INTERESTS).join(','),
    };
    let error = null;
    if (heightText && !(/^\d{3}$/.test(heightText) && d.height >= 140 && d.height <= 220)) error = 'Indiquez une taille en centimètres, entre 140 et 220.';
    else if (/\d{4}|@|https?:|www\./i.test(d.job)) error = 'Le métier ne peut pas contenir de numéro ni de lien.';
    else if (d.interests.split(',').length > config.maxInterests) error = `Choisissez ${config.maxInterests} centres d’intérêt au maximum.`;
    return { d, error };
  }

  function readProfile(req) {
    const v = { name: field(req, 'name', 30), city: field(req, 'city'), intent: field(req, 'intent') };
    let error = null;
    if ([...v.name].length < 2) error = 'Indiquez un prénom ou un pseudo d’au moins 2 lettres.';
    else if (/\d{4}|@|https?:|www\./i.test(v.name)) error = 'Le prénom ne peut pas contenir de numéro ni de lien.';
    else if (!CITIES.includes(v.city)) error = 'Choisissez une ville dans la liste.';
    else if (!Object.hasOwn(INTENTS, v.intent)) error = 'Indiquez ce que vous cherchez.';
    return { v, error };
  }

  // ---------- Pages publiques ----------
  app.get('/', (req, res) => {
    if (req.user) return res.redirect(303, req.user.role === 'admin' ? '/admin' : '/decouvrir');
    page(req, res, 'Rencontres sérieuses au Togo', views.landing(), { wide: true });
  });
  app.get('/securite', (req, res) => page(req, res, 'Conseils de sécurité', views.safety()));
  app.get('/confidentialite', (req, res) => page(req, res, 'Vie privée', views.privacy()));

  app.get('/inscription', (req, res) => (req.user ? res.redirect(303, '/') : page(req, res, 'Inscription', views.signup())));
  app.post('/inscription', async (req, res) => {
    let { v, error } = readProfile(req);
    Object.assign(v, { gender: field(req, 'gender'), seeking: field(req, 'seeking'), birthdate: field(req, 'birthdate'), phone: field(req, 'phone', 30) });
    const password = String(req.body?.password ?? '');
    const phone = normalizePhone(v.phone);
    const age = ageOf(v.birthdate);
    const genders = ['homme', 'femme'];
    if (!error) {
      if (!genders.includes(v.gender) || !genders.includes(v.seeking)) error = 'Indiquez qui vous êtes et qui vous souhaitez rencontrer.';
      else if (age === null || age > 110) error = 'Cette date de naissance n’est pas valide.';
      else if (age < 18) error = 'L’inscription est réservée aux personnes de 18 ans et plus.';
      else if (!phone) error = 'Ce numéro n’est pas valide. Exemple : 90 00 00 00.';
      else if (password.length < 8 || password.length > 100) error = 'Le mot de passe doit contenir entre 8 et 100 caractères.';
      else if (field(req, 'accept') !== '1') error = 'Vous devez confirmer votre âge et avoir lu la page Vie privée.';
      else if (!ipLimit(`signup:${req.ip}`)) error = 'Trop d’essais. Réessayez dans quelques minutes.';
    }
    if (!error) {
      const hash = await auth.hashPassword(password);
      const now = Date.now();
      const r = db.run(
        `INSERT INTO users (phone, password_hash, name, birthdate, gender, seeking, city, intent, created_at, last_seen)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (phone) DO NOTHING`,
        phone, hash, v.name, v.birthdate, v.gender, v.seeking, v.city, v.intent, now, now,
      );
      if (r.changes) {
        startSession(res, Number(r.lastInsertRowid));
        return res.redirect(303, '/profil?info=bienvenue');
      }
      error = 'Un compte existe déjà avec ce numéro. Connectez-vous.';
    }
    res.status(400);
    page(req, res, 'Inscription', views.signup(v), { error });
  });

  app.get('/connexion', (req, res) => (req.user ? res.redirect(303, '/') : page(req, res, 'Connexion', views.login())));
  app.post('/connexion', async (req, res) => {
    const raw = field(req, 'phone', 30);
    const phone = normalizePhone(raw);
    let error = 'Numéro ou mot de passe incorrect.';
    if (!ipLimit(`login:${req.ip}`) || !loginLimit(`${req.ip}|${phone}`)) {
      error = 'Trop d’essais. Réessayez dans 15 minutes.';
    } else {
      const user = phone && db.get('SELECT * FROM users WHERE phone = ?', phone);
      const password = String(req.body?.password ?? '').slice(0, 100);
      if (user && await auth.checkPassword(password, user.password_hash)) {
        if (user.status === 'active') {
          startSession(res, user.id);
          return res.redirect(303, '/');
        }
        error = 'Ce compte est suspendu.';
      }
    }
    res.status(400);
    page(req, res, 'Connexion', views.login({ phone: raw }), { error });
  });
  app.post('/deconnexion', (req, res) => {
    auth.destroySession(db, req.token);
    res.clearCookie(auth.COOKIE);
    res.redirect(303, '/');
  });

  // ---------- Codes par SMS ----------
  /** Le code n'est affiché qu'en mode test, sur cet ordinateur ou pendant l'essai privé. */
  const testCode = (req, code) => (config.smsMode === 'test' && (trial || ['localhost', '127.0.0.1'].includes(req.hostname)) ? code : null);
  const askCode = (req, phone, purpose) => (smsLimit(`ip:${req.ip}`)
    ? sendCode(db, config, sendSms, phone, purpose) : { error: 'limite' });
  const showVerify = (req, res, view = {}, error = null) => {
    if (error) res.status(400);
    page(req, res, 'Vérifier mon numéro', views.verify({ user: req.user, ...view }), { error });
  };
  const unverified = (req, res, next) => (req.user.phone_verified_at ? res.redirect(303, '/decouvrir') : next());

  app.get('/verification', member, unverified, (req, res) => showVerify(req, res));
  app.post('/verification/envoyer', member, unverified, async (req, res) => {
    const { code, error } = await askCode(req, req.user.phone, 'verify');
    showVerify(req, res, { sent: error !== 'envoi', testCode: testCode(req, code) }, SMS_ERRORS[error]);
  });
  app.post('/verification/code', member, unverified, (req, res) => {
    if (!checkCode(db, req.user.phone, 'verify', field(req, 'code'))) return showVerify(req, res, { sent: true }, BAD_CODE);
    db.run('UPDATE users SET phone_verified_at = ? WHERE id = ? AND phone = ?', Date.now(), req.user.id, req.user.phone);
    res.redirect(303, '/decouvrir?info=verifie');
  });
  app.post('/verification/numero', member, unverified, (req, res) => {
    const phone = normalizePhone(field(req, 'phone', 30));
    if (!phone) return showVerify(req, res, {}, 'Ce numéro n’est pas valide. Exemple : 90 00 00 00.');
    if (!ipLimit(`number:${req.user.id}`)) return showVerify(req, res, {}, 'Trop d’essais. Réessayez dans quelques minutes.');
    const changed = db.run('UPDATE OR IGNORE users SET phone = ? WHERE id = ? AND phone_verified_at IS NULL', phone, req.user.id).changes;
    if (!changed) return showVerify(req, res, {}, 'Un compte existe déjà avec ce numéro.');
    res.redirect(303, '/verification');
  });

  // Pendant l'essai, afficher ce code permettrait de prendre le compte d'un autre : l'organisateur s'en charge.
  if (trial) app.use(['/mot-de-passe-oublie', '/nouveau-mot-de-passe'], (req, res) => page(req, res, 'Mot de passe oublié', views.trialForgot()));
  app.get('/mot-de-passe-oublie', (req, res) => page(req, res, 'Mot de passe oublié', views.forgot()));
  app.post('/mot-de-passe-oublie', async (req, res) => {
    const raw = field(req, 'phone', 30);
    const phone = normalizePhone(raw);
    const refuse = (error) => {
      res.status(400);
      page(req, res, 'Mot de passe oublié', views.forgot({ phone: raw }), { error });
    };
    if (!phone) return refuse('Ce numéro n’est pas valide. Exemple : 90 00 00 00.');
    if (!smsLimit(`forgot:${req.ip}`)) return refuse(SMS_ERRORS.limite);
    // Même réponse dans tous les cas : on ne révèle pas si le numéro est inscrit.
    const user = db.get("SELECT id FROM users WHERE phone = ? AND status = 'active'", phone);
    const { code } = user ? await sendCode(db, config, sendSms, phone, 'reset') : {};
    page(req, res, 'Nouveau mot de passe', views.reset({ phone, testCode: testCode(req, code) }));
  });
  app.post('/nouveau-mot-de-passe', async (req, res) => {
    const phone = normalizePhone(field(req, 'phone', 30));
    const password = String(req.body?.password ?? '');
    const refuse = (error) => {
      res.status(400);
      page(req, res, 'Nouveau mot de passe', phone ? views.reset({ phone }) : views.forgot(), { error });
    };
    if (password.length < 8 || password.length > 100) return refuse('Le mot de passe doit contenir entre 8 et 100 caractères.');
    if (!phone || !ipLimit(`reset:${req.ip}`) || !checkCode(db, phone, 'reset', field(req, 'code'))) return refuse(BAD_CODE);
    const hash = await auth.hashPassword(password);
    const user = db.tx(() => {
      const u = db.get("SELECT id FROM users WHERE phone = ? AND status = 'active'", phone);
      if (!u) return null;
      // Recevoir le SMS prouve aussi que le numéro lui appartient.
      db.run('UPDATE users SET password_hash = ?, phone_verified_at = COALESCE(phone_verified_at, ?) WHERE id = ?', hash, Date.now(), u.id);
      db.run('DELETE FROM sessions WHERE user_id = ?', u.id);
      return u;
    });
    if (!user) return refuse(BAD_CODE);
    startSession(res, user.id);
    res.redirect(303, '/profil?info=motdepasse');
  });

  // ---------- Découvrir ----------
  function readFilters(q) {
    const age = (v, d) => (/^\d{2}$/.test(v) && Number(v) >= 18 ? Number(v) : d);
    let [min, max] = [age(q.min, 18), age(q.max, 99)];
    if (min > max) [min, max] = [max, min];
    const pick = (v, list) => (typeof v === 'string' && Object.hasOwn(list, v) ? v : '');
    const f = {
      min, max,
      city: CITIES.includes(q.ville) ? q.ville : '',
      intent: pick(q.intention, INTENTS),
      religion: pick(q.religion, DETAILS.religion.options),
      children: pick(q.enfants, DETAILS.children.options),
      education: pick(q.etudes, DETAILS.education.options),
      interest: pick(q.interet, INTERESTS),
      height: /^\d{3}$/.test(q.taille) && q.taille >= 140 && q.taille <= 220 ? Number(q.taille) : 0,
      verified: q.verifie === '1',
      photo: q.photo === '1',
    };
    const params = {
      ville: f.city, min, max, intention: f.intent, religion: f.religion, enfants: f.children, etudes: f.education,
      interet: f.interest, taille: f.height || '', verifie: f.verified ? '1' : '', photo: f.photo ? '1' : '',
    };
    f.query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '')).toString();
    f.advanced = [f.intent, f.religion, f.children, f.education, f.interest, f.height, f.verified, f.photo].filter(Boolean).length;
    return f;
  }
  // Conditions SQL des filtres, avec des paramètres nommés : jamais de texte du visiteur dans la requête.
  const filterSql = (f) => [
    f.city && 'u.city = :city', f.intent && 'u.intent = :intent', f.religion && 'u.religion = :religion',
    f.children && 'u.children = :children', f.education && 'u.education = :education',
    f.interest && "(',' || u.interests || ',') LIKE '%,' || :interest || ',%'", f.height && 'u.height >= :height',
    f.verified && 'u.phone_verified_at IS NOT NULL',
    f.photo && "EXISTS (SELECT 1 FROM photos p WHERE p.user_id = u.id AND p.status = 'approved')",
  ].filter(Boolean).map((c) => `AND ${c}`).join(' ');
  app.get('/decouvrir', member, (req, res) => {
    const me = req.user;
    const filters = readFilters(req.query);
    const now = Date.now();
    const { city, intent, religion, children, education, interest, height } = filters;
    // D'abord : la personne que l'on vient de faire revenir, ceux qui m'ont fait un super like, puis les profils en Boost.
    const person = db.get(
      `SELECT ${CARD} FROM users u
       WHERE u.id != :me AND u.status = 'active' AND u.role = 'member' AND u.gender = :seeking AND u.seeking = :gender
       AND u.birthdate <= :youngest AND u.birthdate > :oldest ${filterSql(filters)} AND ${NOT_BLOCKED}
       AND NOT EXISTS (SELECT 1 FROM swipes s WHERE s.from_id = :me AND s.to_id = u.id)
       ORDER BY u.id = :first DESC,
         EXISTS (SELECT 1 FROM swipes s WHERE s.from_id = u.id AND s.to_id = :me AND s.super = 1 AND s.kind = 'like') DESC,
         u.boost_until > :now DESC, u.last_seen DESC, u.id LIMIT 1`,
      {
        me: me.id, seeking: me.seeking, gender: me.gender, youngest: yearsAgo(filters.min), oldest: yearsAgo(filters.max + 1),
        first: id(String(req.query.revoir ?? '')), now,
        ...Object.fromEntries(Object.entries({ city, intent, religion, children, education, interest, height }).filter(([, v]) => v)),
      },
    );
    const details = person && {
      photos: photosOf(person.id), answers: answersOf(person.id),
      superLikedMe: superLiked(person.id, me.id), favorite: isFavorite(me.id, person.id),
    };
    page(req, res, 'Découvrir', views.discover({
      person, ...details, filters, likers: likers(me).length, likesLeft: likesLeft(me.id), superLeft: superLeft(me),
      premium: isPremium(me), canRewind: Boolean(lastPass(me.id)), boosted: me.boost_until > now,
      visitors: visitorsOf(me).length,
    }), { wide: true });
  });

  app.post('/swipe', member, (req, res) => {
    const me = req.user;
    const other = visibleMember(me, id(field(req, 'id')));
    // Aimer une réponse, c'est aimer la personne en disant ce qui a plu.
    const question = field(req, 'question') || null;
    const asked = question ? 'like' : field(req, 'kind');
    if (!other || !['like', 'pass', 'super'].includes(asked)) return notFound(req, res);
    const isSuper = asked === 'super' ? 1 : 0;
    const kind = isSuper ? 'like' : asked;
    if (question && !answersOf(other.id).some((a) => a.question === question)) return notFound(req, res);
    const back = readFilters(Object.fromEntries(new URLSearchParams(field(req, 'back')))).query;
    const existing = findMatch(me.id, other.id);
    if (existing) return res.redirect(303, `/messages/${existing.id}`);
    if (kind === 'like' && !me.phone_verified_at) return res.redirect(303, '/verification?info=verifier');
    if (isSuper && superLeft(me) === 0) return res.redirect(303, '/premium?info=superlimite');
    if (kind === 'like' && !isSuper && !isPremium(me) && likesLeft(me.id) === 0) return res.redirect(303, '/premium?info=limite');
    const matchId = db.tx(() => {
      db.run(`INSERT INTO swipes (from_id, to_id, kind, created_at, question, super) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT (from_id, to_id) DO UPDATE SET kind = excluded.kind, created_at = excluded.created_at,
          question = excluded.question, super = excluded.super`,
      me.id, other.id, kind, Date.now(), question, isSuper);
      const mutual = kind === 'like' && db.get("SELECT 1 FROM swipes WHERE from_id = ? AND to_id = ? AND kind = 'like'", other.id, me.id);
      if (!mutual) return null;
      return db.run('INSERT INTO matches (a_id, b_id, created_at) VALUES (?, ?, ?)', Math.min(me.id, other.id), Math.max(me.id, other.id), Date.now()).lastInsertRowid;
    });
    if (matchId) push.send(other.id, { title: 'Nouveau match !', body: 'Quelqu’un vous plaît aussi. Écrivez-lui.', url: `/messages/${matchId}`, tag: 'match' });
    else if (isSuper) push.send(other.id, { title: 'Super like', body: 'Quelqu’un vous a fait un super like.', url: '/decouvrir', tag: 'super' });
    res.redirect(303, matchId ? `/match/${matchId}` : `/decouvrir?${back}`);
  });

  app.get('/match/:id', member, (req, res) => {
    const c = conversation(req.user, id(req.params.id));
    if (!c) return notFound(req, res);
    const me = db.get(`SELECT ${CARD} FROM users u WHERE u.id = ?`, req.user.id);
    page(req, res, 'C’est un match', views.matched({ ...c, me }));
  });

  // Premium : revenir sur le dernier profil passé, et mettre son profil en avant.
  app.post('/swipe/retour', member, (req, res) => {
    if (!isPremium(req.user)) return res.redirect(303, '/premium?info=premium');
    const last = lastPass(req.user.id);
    if (!last) return res.redirect(303, '/decouvrir');
    db.run('DELETE FROM swipes WHERE from_id = ? AND to_id = ?', req.user.id, last.to_id);
    res.redirect(303, `/decouvrir?revoir=${last.to_id}`);
  });
  app.post('/boost', member, (req, res) => {
    if (!isPremium(req.user)) return res.redirect(303, '/premium?info=premium');
    const now = Date.now();
    if (req.user.last_boost_at > now - 864e5) return res.redirect(303, '/decouvrir?info=boostattente');
    db.run('UPDATE users SET boost_until = ?, last_boost_at = ? WHERE id = ?', now + config.boostMinutes * 60e3, now, req.user.id);
    res.redirect(303, '/decouvrir?info=boost');
  });

  app.get('/likes', member, (req, res) => {
    const people = likers(req.user);
    const premium = isPremium(req.user);
    page(req, res, 'Ils vous ont aimé', views.likes({ count: people.length, people: premium ? people : [], premium }));
  });

  app.get('/membres/:id', member, (req, res) => {
    const person = visibleMember(req.user, id(req.params.id));
    if (!person) return notFound(req, res);
    db.run(`INSERT INTO visits VALUES (?, ?, ?)
      ON CONFLICT (visitor_id, visited_id) DO UPDATE SET visited_at = excluded.visited_at`, req.user.id, person.id, Date.now());
    page(req, res, person.name, views.member({
      person, photos: photosOf(person.id), answers: answersOf(person.id), match: findMatch(req.user.id, person.id),
      superLikedMe: superLiked(person.id, req.user.id), favorite: isFavorite(req.user.id, person.id),
    }), { wide: true });
  });
  app.post('/membres/:id/favori', member, (req, res) => {
    const person = visibleMember(req.user, id(req.params.id));
    if (!person) return notFound(req, res);
    if (isFavorite(req.user.id, person.id)) db.run('DELETE FROM favorites WHERE user_id = ? AND fav_id = ?', req.user.id, person.id);
    else db.run('INSERT INTO favorites VALUES (?, ?, ?)', req.user.id, person.id, Date.now());
    res.redirect(303, field(req, 'from') === 'favoris' ? '/favoris' : `/membres/${person.id}`);
  });
  app.get('/favoris', member, (req, res) => {
    const people = db.all(`SELECT ${CARD} FROM favorites f JOIN users u ON u.id = f.fav_id
      WHERE f.user_id = :me AND u.status = 'active' AND u.gender = :seeking AND u.seeking = :gender AND ${NOT_BLOCKED}
      ORDER BY f.created_at DESC LIMIT 200`, { me: req.user.id, seeking: req.user.seeking, gender: req.user.gender });
    page(req, res, 'Mes favoris', views.favorites({ people }));
  });
  app.get('/visites', member, (req, res) => {
    const people = visitorsOf(req.user);
    const premium = isPremium(req.user);
    page(req, res, 'Visites de mon profil', views.visitors({ count: people.length, people: premium ? people : [], premium }));
  });
  const block = (me, other) => db.run('INSERT OR IGNORE INTO blocks VALUES (?, ?, ?)', me, other, Date.now());
  app.post('/membres/:id/bloquer', member, (req, res) => {
    const person = visibleMember(req.user, id(req.params.id));
    if (!person) return notFound(req, res);
    block(req.user.id, person.id);
    res.redirect(303, '/decouvrir?info=bloque');
  });
  app.post('/membres/:id/signaler', member, (req, res) => {
    const person = visibleMember(req.user, id(req.params.id));
    const reason = field(req, 'reason');
    if (!person || !Object.hasOwn(REPORT_REASONS, reason)) return notFound(req, res);
    db.tx(() => {
      db.run('INSERT INTO reports (reporter_id, reported_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?)',
        req.user.id, person.id, reason, field(req, 'details', 1000), Date.now());
      block(req.user.id, person.id);
    });
    res.redirect(303, '/decouvrir?info=signale');
  });

  // ---------- Messages ----------
  app.get('/messages', member, (req, res) => {
    const items = db.all(
      `SELECT x.id AS match_id, ${CARD},
         (SELECT body FROM messages m WHERE m.match_id = x.id ORDER BY m.id DESC LIMIT 1) AS last_body,
         (SELECT COUNT(*) FROM messages m WHERE m.match_id = x.id AND m.sender_id != :me AND m.read_at IS NULL) AS unread
       FROM matches x JOIN users u ON u.id = CASE WHEN x.a_id = :me THEN x.b_id ELSE x.a_id END
       WHERE (x.a_id = :me OR x.b_id = :me) AND u.status = 'active' AND ${NOT_BLOCKED}
       ORDER BY COALESCE((SELECT MAX(created_at) FROM messages m WHERE m.match_id = x.id), x.created_at) DESC`, { me: req.user.id });
    page(req, res, 'Messages', views.matches({ items }));
  });
  const markRead = (matchId, me) => db.run('UPDATE messages SET read_at = ? WHERE match_id = ? AND sender_id != ? AND read_at IS NULL', Date.now(), matchId, me);
  app.get('/messages/:id', member, (req, res) => {
    const c = conversation(req.user, id(req.params.id));
    if (!c) return notFound(req, res);
    markRead(c.match.id, req.user.id);
    const messages = db.all('SELECT * FROM messages WHERE match_id = ? ORDER BY id DESC LIMIT 200', c.match.id).reverse();
    const liked = db.all(`SELECT s.from_id, a.question, a.answer FROM swipes s JOIN answers a ON a.user_id = s.to_id AND a.question = s.question
      WHERE (s.from_id = :me AND s.to_id = :other) OR (s.from_id = :other AND s.to_id = :me)`, { me: req.user.id, other: c.person.id });
    page(req, res, c.person.name, views.chat({ ...c, messages, liked, me: req.user.id, superLikedMe: superLiked(c.person.id, req.user.id) }));
  });
  app.get('/messages/:id/nouveaux', member, (req, res) => {
    const c = conversation(req.user, id(req.params.id));
    if (!c) return res.status(404).json([]);
    const rows = db.all('SELECT id, sender_id, body, image, created_at FROM messages WHERE match_id = ? AND id > ? ORDER BY id LIMIT 100', c.match.id, id(String(req.query.apres)));
    markRead(c.match.id, req.user.id);
    const seen = db.get('SELECT MAX(id) n FROM messages WHERE match_id = ? AND sender_id = ? AND read_at IS NOT NULL', c.match.id, req.user.id).n;
    res.json({
      seen,
      messages: rows.map((m) => ({
        id: m.id, mine: m.sender_id === req.user.id, body: m.body, at: m.created_at,
        image: m.image ? `/messages/${c.match.id}/photos/${m.id}` : null,
      })),
    });
  });
  app.post('/messages/:id', member, (req, res) => {
    const c = conversation(req.user, id(req.params.id));
    if (!c) return notFound(req, res);
    const body = field(req, 'body', 1000);
    if (body) {
      db.run('INSERT INTO messages (match_id, sender_id, body, created_at) VALUES (?, ?, ?, ?)', c.match.id, req.user.id, body, Date.now());
      notifyMessage(c);
    }
    res.redirect(303, `/messages/${c.match.id}`);
  });
  // Le texte du message n'apparaît pas sur l'écran verrouillé.
  const notifyMessage = (c) => push.send(c.person.id, { title: 'Nouveau message', body: 'Vous avez reçu un message.', url: `/messages/${c.match.id}`, tag: `m${c.match.id}` });
  app.post('/messages/:id/photos', member, express.raw({ type: 'image/jpeg', limit: '3mb' }), (req, res) => {
    const c = conversation(req.user, id(req.params.id));
    if (!c) return res.status(404).json({ error: 'Conversation introuvable.' });
    if (!ipLimit(`chatphoto:${req.user.id}`)) return res.status(429).json({ error: 'Trop de photos envoyées. Réessayez plus tard.' });
    const jpeg = cleanJpeg(req.body);
    if (!jpeg) return res.status(400).json({ error: 'Cette image n’est pas lisible.' });
    const filename = `${randomBytes(16).toString('hex')}.jpg`;
    fs.writeFileSync(path.join(uploads, filename), jpeg);
    db.run("INSERT INTO messages (match_id, sender_id, body, image, created_at) VALUES (?, ?, '', ?, ?)", c.match.id, req.user.id, filename, Date.now());
    notifyMessage(c);
    res.json({ ok: true });
  });
  app.get('/messages/:id/photos/:mid', member, (req, res) => {
    const c = conversation(req.user, id(req.params.id));
    const m = c && db.get('SELECT image FROM messages WHERE id = ? AND match_id = ? AND image IS NOT NULL', id(req.params.mid), c.match.id);
    if (!m) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600').type('jpeg').sendFile(m.image, { root: uploads, cacheControl: false });
  });

  // ---------- Notifications ----------
  const json = express.json({ limit: '4kb' });
  app.post('/notifications', member, json, (req, res) => {
    const s = req.body ?? {};
    const [endpoint, p256dh, auth] = [s.endpoint, s.keys?.p256dh, s.keys?.auth].map((v) => (typeof v === 'string' ? v : ''));
    if (!validEndpoint(endpoint) || !/^[\w-]{20,200}$/.test(p256dh) || !/^[\w-]{8,60}$/.test(auth)) {
      return res.status(400).json({ error: 'Abonnement refusé.' });
    }
    db.run(`INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`,
    req.user.id, endpoint, p256dh, auth, Date.now());
    res.json({ ok: true });
  });
  app.post('/notifications/retirer', member, json, (req, res) => {
    db.run('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?', req.user.id, String(req.body?.endpoint ?? ''));
    res.json({ ok: true });
  });

  // ---------- Profil et photos ----------
  const myPhotos = (userId) => db.all('SELECT * FROM photos WHERE user_id = ? ORDER BY id', userId);
  const showProfile = (req, res, { user = req.user, answers = answersOf(req.user.id), error = null } = {}) => {
    if (error) res.status(400);
    page(req, res, 'Mon profil', views.profile({ user, answers, photos: myPhotos(req.user.id), pushKey: push.publicKey }), { error });
  };
  app.get('/profil', signedIn, (req, res) => showProfile(req, res));
  app.post('/profil/reponses', member, (req, res) => {
    const answers = Array.from({ length: config.maxAnswers }, (_, i) => (
      { question: field(req, `question${i}`), answer: field(req, `answer${i}`, 160) })).filter((a) => a.answer);
    let error = null;
    if (answers.some((a) => !Object.hasOwn(QUESTIONS, a.question))) error = 'Choisissez une question pour chaque réponse.';
    else if (new Set(answers.map((a) => a.question)).size < answers.length) error = 'Choisissez trois questions différentes.';
    if (error) return showProfile(req, res, { answers, error });
    db.tx(() => {
      db.run('DELETE FROM answers WHERE user_id = ?', req.user.id);
      answers.forEach((a, i) => db.run('INSERT INTO answers VALUES (?, ?, ?, ?)', req.user.id, a.question, a.answer, i));
    });
    res.redirect(303, '/profil?info=reponses');
  });
  app.post('/profil', member, (req, res) => {
    const { v, error: base } = readProfile(req);
    v.bio = field(req, 'bio', 500);
    const { d, error: more } = readDetails(req);
    const error = base || more;
    if (error) return showProfile(req, res, { user: { ...req.user, ...v, ...d }, error });
    db.run(`UPDATE users SET name = ?, city = ?, intent = ?, bio = ?, height = ?, religion = ?, children = ?, education = ?,
      job = ?, languages = ?, interests = ? WHERE id = ?`, v.name, v.city, v.intent, v.bio, d.height, d.religion, d.children,
    d.education, d.job, d.languages, d.interests, req.user.id);
    res.redirect(303, '/profil?info=enregistre');
  });
  app.post('/profil/options', member, (req, res) => {
    db.run('UPDATE users SET show_online = ? WHERE id = ?', field(req, 'show_online') === '1' ? 1 : 0, req.user.id);
    res.redirect(303, '/profil?info=options');
  });
  app.post('/profil/supprimer', member, async (req, res) => {
    if (!loginLimit(`delete:${req.user.id}`) || !await auth.checkPassword(String(req.body?.password ?? '').slice(0, 100), req.user.password_hash)) {
      return showProfile(req, res, { error: 'Mot de passe incorrect : le compte n’a pas été supprimé.' });
    }
    const photos = [...myPhotos(req.user.id), ...db.all(`SELECT m.image AS filename FROM messages m JOIN matches x ON x.id = m.match_id
      WHERE (x.a_id = :me OR x.b_id = :me) AND m.image IS NOT NULL`, { me: req.user.id })];
    db.run('DELETE FROM users WHERE id = ?', req.user.id);
    db.run('DELETE FROM codes WHERE phone = ?', req.user.phone);
    removeFiles(photos);
    res.clearCookie(auth.COOKIE);
    res.redirect(303, '/?info=supprime');
  });

  app.post('/photos', member, express.raw({ type: 'image/jpeg', limit: '3mb' }), (req, res) => {
    const jpeg = cleanJpeg(req.body);
    if (!jpeg) return res.status(400).json({ error: 'Cette image n’est pas lisible.' });
    if (myPhotos(req.user.id).length >= config.maxPhotos) return res.status(400).json({ error: 'Vous avez déjà le maximum de photos.' });
    const filename = `${randomBytes(16).toString('hex')}.jpg`;
    fs.writeFileSync(path.join(uploads, filename), jpeg);
    db.run('INSERT INTO photos (user_id, filename, created_at) VALUES (?, ?, ?)', req.user.id, filename, Date.now());
    res.json({ ok: true });
  });
  app.get('/photos/:id', signedIn, (req, res) => {
    const photo = db.get('SELECT * FROM photos WHERE id = ?', id(req.params.id));
    const allowed = photo && (photo.user_id === req.user.id || req.user.role === 'admin'
      || (photo.status === 'approved' && visibleMember(req.user, photo.user_id)));
    if (!allowed) return res.status(404).end();
    res.set('Cache-Control', 'private, max-age=3600').type('jpeg').sendFile(photo.filename, { root: uploads, cacheControl: false });
  });
  function deletePhoto(photo) {
    db.run('DELETE FROM photos WHERE id = ?', photo.id);
    removeFiles([photo]);
  }
  app.post('/photos/:id/supprimer', member, (req, res) => {
    const photo = db.get('SELECT * FROM photos WHERE id = ? AND user_id = ?', id(req.params.id), req.user.id);
    if (!photo) return notFound(req, res);
    deletePhoto(photo);
    res.redirect(303, '/profil');
  });

  // ---------- Abonnement ----------
  app.get('/premium', member, (req, res) => page(req, res, 'Premium', views.premium({ user: req.user, mode: config.paymentMode })));
  app.post('/premium', member, (req, res) => {
    if (config.paymentMode !== 'demo') return res.redirect(303, '/premium');
    const reference = createPayment(db, req.user.id, field(req, 'plan'), 'demo');
    res.redirect(303, reference ? `/paiement/${reference}` : '/premium');
  });
  const myPayment = (req) => config.paymentMode === 'demo'
    && db.get("SELECT * FROM payments WHERE reference = ? AND user_id = ? AND status = 'pending' AND provider = 'demo'", req.params.ref, req.user.id);
  app.get('/paiement/:ref', member, (req, res) => {
    const payment = myPayment(req);
    if (!payment) return notFound(req, res);
    page(req, res, 'Paiement', views.demoPayment({ payment }));
  });
  app.post('/paiement/:ref', member, (req, res) => {
    const payment = myPayment(req);
    if (!payment || !confirmPayment(db, payment.reference)) return notFound(req, res);
    res.redirect(303, '/premium?info=paye');
  });

  // ---------- Administration ----------
  app.get('/admin', admin, (req, res) => {
    const n = (sql, ...args) => db.get(sql, ...args).n;
    const now = Date.now();
    const stats = [
      ['Membres', n("SELECT COUNT(*) n FROM users WHERE role = 'member'")],
      ['Actifs sur 7 jours', n("SELECT COUNT(*) n FROM users WHERE role = 'member' AND last_seen > ?", now - 7 * 864e5)],
      ['Abonnés Premium', n('SELECT COUNT(*) n FROM users WHERE premium_until > ?', now)],
      ['Rencontres', n('SELECT COUNT(*) n FROM matches')],
      ['Encaissé sur 30 jours', `${n("SELECT COALESCE(SUM(amount), 0) n FROM payments WHERE status = 'paid' AND provider != 'demo' AND paid_at > ?", now - 30 * 864e5).toLocaleString('fr-FR')} F`],
    ];
    page(req, res, 'Administration', views.admin({
      stats,
      photos: db.all("SELECT p.id, u.name FROM photos p JOIN users u ON u.id = p.user_id WHERE p.status = 'pending' ORDER BY p.id LIMIT 30"),
      reports: db.all("SELECT r.*, u.name, u.status AS user_status FROM reports r JOIN users u ON u.id = r.reported_id WHERE r.status = 'open' ORDER BY r.id LIMIT 50"),
      members: db.all("SELECT * FROM users WHERE role = 'member' ORDER BY id DESC LIMIT 30"),
    }), { wide: true });
  });
  app.post('/admin/photos/:id', admin, (req, res) => {
    const photo = db.get("SELECT * FROM photos WHERE id = ? AND status = 'pending'", id(req.params.id));
    const action = field(req, 'action');
    if (photo && action === 'approve') db.run("UPDATE photos SET status = 'approved' WHERE id = ?", photo.id);
    if (photo && action === 'reject') deletePhoto(photo);
    res.redirect(303, '/admin');
  });
  app.post('/admin/signalements/:id', admin, (req, res) => {
    db.run("UPDATE reports SET status = 'closed' WHERE id = ?", id(req.params.id));
    res.redirect(303, '/admin');
  });
  app.post('/admin/membres/:id/statut', admin, (req, res) => {
    const status = field(req, 'status');
    if (['active', 'suspended'].includes(status)) {
      const userId = id(req.params.id);
      db.run("UPDATE users SET status = ? WHERE id = ? AND role = 'member'", status, userId);
      if (status === 'suspended') db.run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE id = ? AND role = 'member')", userId);
    }
    res.redirect(303, '/admin');
  });

  app.use(notFound);
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    if (req.path === '/photos') return res.status(status).json({ error: 'La photo n’a pas pu être envoyée.' });
    fail(req, res, status, 'Une erreur est survenue', 'Réessayez dans un instant.');
  });
  return app;
}
