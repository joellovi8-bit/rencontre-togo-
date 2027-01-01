import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createApp } from '../src/app.js';
import { series } from '../src/admin.js';
import { config } from '../src/config.js';
import { sendCode } from '../src/codes.js';
import { smsSender } from '../src/sms.js';
import { openDb } from '../src/db.js';
import { confirmPayment, createPayment } from '../src/payments.js';
import { ageOf, cleanJpeg, normalizePhone, yearsAgo } from '../src/util.js';

let db, server, base, dir;
let smsDown = false;
const inbox = [];
const fakeSms = async (phone, text) => {
  if (smsDown) throw new Error('panne');
  inbox.push({ phone, code: text.match(/\d{6}/)[0] });
};
const codesFor = (phone) => inbox.filter((m) => m.phone === `+228${phone}`).map((m) => m.code);
const wrong = (code) => (code === '000000' ? '111111' : '000000');
// Avance l'horloge des SMS d'un numéro de deux minutes.
const wait = (phone) => db.run('UPDATE sms_log SET created_at = created_at - 120000 WHERE phone = ?', `+228${phone}`);
let nextPhone = 90000000;
const pushed = [];
const fakePush = { publicKey: 'cle-test', send: (userId, message) => pushed.push({ userId, ...message }) };

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-'));
  db = openDb(dir);
  server = createApp(db, { ...config, dataDir: dir, paymentMode: 'demo', freeLikesPerDay: 2, trustProxy: true }, fakeSms, fakePush).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://localhost:${server.address().port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const call = (cookie, url, form, headers = {}) => fetch(base + url, {
  redirect: 'manual',
  method: form ? 'POST' : 'GET',
  headers: { cookie, ...(form && { origin: base }), ...headers },
  body: form ? (Buffer.isBuffer(form) ? form : new URLSearchParams(form)) : undefined,
});
const form = (over) => ({ name: 'Test', city: 'Lomé', intent: 'serieux', gender: 'homme', seeking: 'femme', birthdate: '1995-05-05', phone: String(nextPhone++), password: 'motdepasse1', accept: '1', ...over });
async function join(over, verified = true) {
  const data = form(over);
  // Une adresse différente par inscription : sinon la limite par adresse arrête les tests.
  const res = await call('', '/inscription', data, { 'x-forwarded-for': `10.0.${nextPhone % 200}.${Math.floor(nextPhone / 200) % 200}` });
  assert.equal(res.status, 303);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  if (verified) db.run('UPDATE users SET phone_verified_at = 1 WHERE phone = ?', `+228${data.phone}`);
  return { cookie, phone: data.phone, id: db.get('SELECT id FROM users WHERE phone = ?', `+228${data.phone}`).id };
}
const woman = { name: 'Elle', gender: 'femme', seeking: 'homme' };
async function pair() {
  const [a, b] = [await join(), await join(woman)];
  await call(a.cookie, '/swipe', { id: b.id, kind: 'like' });
  const res = await call(b.cookie, '/swipe', { id: a.id, kind: 'like' });
  assert.match(res.headers.get('location'), /^\/match\/\d+$/);
  return { a, b, chat: res.headers.get('location').replace('/match/', '/messages/') };
}
const segment = (marker, data) => Buffer.concat([Buffer.from([0xff, marker, 0, data.length + 2]), data]);
const jpeg = Buffer.concat([
  Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.alloc(14)), segment(0xe1, Buffer.from('Exif GPS-SECRET')),
  segment(0xdb, Buffer.alloc(65)), segment(0xda, Buffer.alloc(10)), Buffer.alloc(40, 1), Buffer.from([0xff, 0xd9]),
]);

test('numéros, âges et photos', () => {
  assert.equal(normalizePhone('90 12 34 56'), '+22890123456');
  assert.equal(normalizePhone('00228 90123456'), '+22890123456');
  assert.equal(normalizePhone('+33 6 12 34 56 78'), '+33612345678');
  assert.equal(normalizePhone('1234'), null);
  const now = new Date('2026-12-19T12:00:00Z');
  assert.equal(ageOf('2008-12-19', now), 18);
  assert.equal(ageOf('2008-12-20', now), 17);
  assert.equal(ageOf('2001-02-30', now), null);
  assert.ok(!cleanJpeg(jpeg).includes('GPS-SECRET'));
  assert.equal(cleanJpeg(Buffer.alloc(500)), null);
});

test('inscription : mineur, doublon et champs invalides refusés', async () => {
  const { phone } = await join();
  const bads = [{ birthdate: yearsAgo(17) }, { phone }, { phone: '12' }, { password: 'court' }, { accept: '' }, { city: 'Paris' }];
  for (const bad of bads) {
    const res = await call('', '/inscription', form(bad));
    assert.equal(res.status, 400, JSON.stringify(bad));
    assert.equal(res.headers.get('set-cookie'), null);
  }
});

test('connexion, déconnexion et limite d’essais', async () => {
  const { phone, cookie } = await join();
  assert.equal((await call('', '/connexion', { phone, password: 'motdepasse1' })).status, 303);
  await call(cookie, '/deconnexion', {});
  assert.equal((await call(cookie, '/decouvrir')).headers.get('location'), '/connexion');
  for (let i = 0; i < 8; i += 1) await call('', '/connexion', { phone, password: 'faux' });
  assert.equal((await call('', '/connexion', { phone, password: 'motdepasse1' })).status, 400);
});

test('une requête venue d’un autre site est refusée', async () => {
  const { cookie } = await join();
  for (const origin of ['https://pirate.example', 'null']) {
    assert.equal((await call(cookie, '/deconnexion', {}, { origin })).status, 403);
  }
  assert.equal((await call(cookie, '/profil')).status, 200);
});

test('j’aime réciproque, messages, et accès interdit aux autres', async () => {
  const { a, b, chat } = await pair();
  await call(a.cookie, chat, { body: '<script>alert(1)</script>' });
  const text = await (await call(b.cookie, chat)).text();
  assert.ok(text.includes('&lt;script&gt;alert(1)'));
  assert.ok(!text.includes('<script>alert'));
  const intruder = await join();
  assert.equal((await call(intruder.cookie, chat)).status, 404);
  assert.equal((await call(intruder.cookie, chat, { body: 'x' })).status, 404);
  assert.equal((await call(intruder.cookie, `${chat}/nouveaux?apres=0`)).status, 404);
  assert.equal((await (await call(b.cookie, `${chat}/nouveaux?apres=0`)).json()).messages.length, 1);
});

test('bloquer coupe la conversation des deux côtés', async () => {
  const { a, b, chat } = await pair();
  await call(b.cookie, `/membres/${a.id}/signaler`, { reason: 'argent' });
  assert.equal((await call(a.cookie, chat, { body: 'x' })).status, 404);
  assert.equal((await call(b.cookie, chat)).status, 404);
  assert.equal((await call(a.cookie, `/membres/${b.id}`)).status, 404);
});

test('limite gratuite, puis Premium après un paiement compté une seule fois', async () => {
  const me = await join();
  const others = [await join(woman), await join(woman), await join(woman)];
  for (const o of others) await call(me.cookie, '/swipe', { id: o.id, kind: 'like' });
  const count = () => db.get('SELECT COUNT(*) n FROM swipes WHERE from_id = ?', me.id).n;
  assert.equal(count(), 2);
  const ref = createPayment(db, me.id, 'semaine', 'demo');
  assert.equal(confirmPayment(db, ref), true);
  assert.equal(confirmPayment(db, ref), false);
  const left = db.get('SELECT premium_until p FROM users WHERE id = ?', me.id).p - Date.now();
  assert.ok(left > 6.9 * 864e5 && left <= 7 * 864e5);
  await call(me.cookie, '/swipe', { id: others[2].id, kind: 'like' });
  assert.equal(count(), 3);
  assert.equal(createPayment(db, me.id, 'toString', 'demo'), null);
});

test('qui m’a aimé reste caché sans Premium', async () => {
  const me = await join();
  const fan = await join({ ...woman, name: 'Admiratrice' });
  await call(fan.cookie, '/swipe', { id: me.id, kind: 'like' });
  assert.ok(!(await (await call(me.cookie, '/likes')).text()).includes('Admiratrice'));
  confirmPayment(db, createPayment(db, me.id, 'mois', 'demo'));
  assert.ok((await (await call(me.cookie, '/likes')).text()).includes('Admiratrice'));
});

test('filtres d’âge et de ville', async () => {
  const me = await join({ city: 'Mango' });
  await join({ ...woman, name: 'Quarantaine', city: 'Mango', birthdate: yearsAgo(40) });
  const see = async (q) => (await (await call(me.cookie, `/decouvrir?ville=Mango&${q}`)).text()).includes('Quarantaine');
  assert.equal(await see('min=40&max=40'), true);
  assert.equal(await see('min=18&max=39'), false);
  assert.equal(await see('min=41&max=60'), false);
});

test('photo invisible avant validation, administration protégée, suspension', async () => {
  const me = await join();
  const other = await join(woman);
  const boss = await join();
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", boss.id);
  const up = (body) => call(me.cookie, '/photos', body, { 'content-type': 'image/jpeg' });
  assert.equal((await up(Buffer.alloc(300))).status, 400);
  assert.equal((await up(jpeg)).status, 200);
  const photo = db.get('SELECT * FROM photos WHERE user_id = ?', me.id);
  assert.equal((await call(other.cookie, `/photos/${photo.id}`)).status, 404);
  assert.equal((await call(me.cookie, '/admin')).status, 404);
  assert.equal((await call(me.cookie, `/admin/photos/${photo.id}`, { action: 'approve' })).status, 404);
  await call(boss.cookie, `/admin/photos/${photo.id}`, { action: 'approve' });
  assert.equal((await call(other.cookie, `/photos/${photo.id}`)).status, 200);
  assert.equal((await call(boss.cookie, '/admin')).status, 200);
  await call(boss.cookie, `/admin/membres/${me.id}/statut`, { status: 'suspended' });
  assert.equal((await call(me.cookie, '/decouvrir')).headers.get('location'), '/connexion');
  assert.equal((await call(other.cookie, `/photos/${photo.id}`)).status, 404);
});

test('suppression du compte : mot de passe exigé, tout est effacé', async () => {
  const { a, chat } = await pair();
  await call(a.cookie, chat, { body: 'bonjour' });
  await call(a.cookie, '/photos', jpeg, { 'content-type': 'image/jpeg' });
  const file = path.join(dir, 'uploads', db.get('SELECT filename f FROM photos WHERE user_id = ?', a.id).f);
  assert.equal((await call(a.cookie, '/profil/supprimer', { password: 'faux' })).status, 400);
  assert.ok(fs.existsSync(file));
  assert.equal((await call(a.cookie, '/profil/supprimer', { password: 'motdepasse1' })).status, 303);
  assert.ok(!fs.existsSync(file));
  assert.equal(db.get('SELECT COUNT(*) n FROM messages WHERE sender_id = ?', a.id).n, 0);
});

test('sans numéro vérifié : pas de j’aime, puis le code débloque une seule fois', async () => {
  const me = await join({}, false);
  const her = await join(woman);
  const like = () => call(me.cookie, '/swipe', { id: her.id, kind: 'like' });
  assert.equal((await like()).headers.get('location'), '/verification?info=verifier');
  assert.equal((await call(me.cookie, '/verification/envoyer', {})).status, 200);
  const [code] = codesFor(me.phone);
  assert.ok(!JSON.stringify(db.all('SELECT * FROM codes')).includes(code));
  assert.equal((await call(me.cookie, '/verification/code', { code: wrong(code) })).status, 400);
  assert.equal((await call(me.cookie, '/verification/code', { code })).status, 303);
  assert.equal((await call('', '/nouveau-mot-de-passe', { phone: me.phone, code, password: 'motdepasse2' })).status, 400);
  assert.match((await like()).headers.get('location'), /^\/decouvrir/);
});

test('cinq mauvais essais ou dix minutes rendent le code inutilisable', async () => {
  const me = await join({}, false);
  await call(me.cookie, '/verification/envoyer', {});
  const first = codesFor(me.phone)[0];
  for (let i = 0; i < 5; i += 1) await call(me.cookie, '/verification/code', { code: wrong(first) });
  assert.equal((await call(me.cookie, '/verification/code', { code: first })).status, 400);
  wait(me.phone);
  await call(me.cookie, '/verification/envoyer', {});
  db.run('UPDATE codes SET expires_at = 1 WHERE phone = ?', `+228${me.phone}`);
  assert.equal((await call(me.cookie, '/verification/code', { code: codesFor(me.phone)[1] })).status, 400);
});

test('mot de passe oublié : nouveau mot de passe, anciennes sessions fermées', async () => {
  const me = await join({}, false);
  const ask = (phone) => call('', '/mot-de-passe-oublie', { phone });
  const known = await ask(me.phone);
  const code = codesFor(me.phone)[0];
  const unknown = await ask('99999999');
  assert.equal(known.status, unknown.status);
  assert.equal(codesFor('99999999').length, 0);
  const mask = async (r, phone) => (await r.text()).replaceAll(`+228${phone}`, 'X').replace(/<p class="flash">Mode test.*?<\/p>/, '').replace(/\s+/g, ' ');
  assert.equal(await mask(known, me.phone), await mask(unknown, '99999999'));
  assert.equal((await call('', '/nouveau-mot-de-passe', { phone: me.phone, code, password: 'court' })).status, 400);
  const done = await call('', '/nouveau-mot-de-passe', { phone: me.phone, code, password: 'motdepasse2' });
  assert.equal(done.status, 303);
  assert.equal((await call(me.cookie, '/decouvrir')).headers.get('location'), '/connexion');
  assert.equal((await call('', '/connexion', { phone: me.phone, password: 'motdepasse1' })).status, 400);
  assert.equal((await call('', '/connexion', { phone: me.phone, password: 'motdepasse2' })).status, 303);
  assert.ok(db.get('SELECT phone_verified_at v FROM users WHERE id = ?', me.id).v);
});

test('corriger son numéro : pas celui d’un autre, et plus après vérification', async () => {
  const me = await join({}, false);
  const other = await join();
  const change = (cookie, phone) => call(cookie, '/verification/numero', { phone });
  assert.equal((await change(me.cookie, other.phone)).status, 400);
  const phone = String(nextPhone++);
  assert.equal((await change(me.cookie, phone)).headers.get('location'), '/verification');
  await change(other.cookie, String(nextPhone++));
  assert.equal(db.get('SELECT phone p FROM users WHERE id = ?', other.id).p, `+228${other.phone}`);
});

test('limites de SMS : une minute, trois par jour, plafond du site, panne', async () => {
  const sms = { appName: 'Test', smsPerNumberPerDay: 3, smsPerDay: 1000 };
  const send = (phone, cfg = sms) => sendCode(db, cfg, fakeSms, `+228${phone}`, 'verify');
  const phone = String(nextPhone++);
  assert.ok((await send(phone)).code);
  assert.equal((await send(phone)).error, 'attente');
  for (let i = 0; i < 2; i += 1) { wait(phone); assert.ok((await send(phone)).code); }
  wait(phone);
  assert.equal((await send(phone)).error, 'limite');
  assert.equal((await send(String(nextPhone++), { ...sms, smsPerDay: 1 })).error, 'limite');
  smsDown = true;
  assert.equal((await send(String(nextPhone++))).error, 'envoi');
  smsDown = false;
  await assert.rejects(smsSender({ smsMode: 'off' })('+22890000000', 'x'));
});

test('une base créée avant cette version est mise à jour sans perte', () => {
  const old = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-old-'));
  let d = openDb(old);
  d.run("INSERT INTO users (phone, password_hash, name, birthdate, gender, seeking, city, intent, created_at, last_seen) VALUES ('+22890', 'x', 'A', '1990-01-01', 'homme', 'femme', 'Lomé', 'amitie', 1, 1)");
  d.run('ALTER TABLE users DROP COLUMN phone_verified_at');
  d.run('ALTER TABLE swipes DROP COLUMN question');
  d.close();
  d = openDb(old);
  assert.equal(d.get('SELECT phone_verified_at v FROM users').v, null);
  assert.equal(d.all('SELECT question FROM swipes').length, 0);
  d.close();
  fs.rmSync(old, { recursive: true, force: true });
});

test('réponses aux questions : enregistrées, échappées, trois au maximum et sans doublon', async () => {
  const me = await join();
  const her = await join(woman);
  const save = (cookie, data) => call(cookie, '/profil/reponses', data);
  assert.equal((await save(her.cookie, { question0: 'plat', answer0: 'a', question1: 'plat', answer1: 'b' })).status, 400);
  assert.equal((await save(her.cookie, { question0: 'toString', answer0: 'a' })).status, 400);
  assert.equal((await save(her.cookie, { question0: '', answer0: 'a' })).status, 400);
  const ok = { question0: 'plat', answer0: '<b>Fufu</b>', question1: 'rire', answer1: 'Tout', question2: 'voyage', answer2: '', question3: 'defaut', answer3: 'quatre' };
  assert.equal((await save(her.cookie, ok)).headers.get('location'), '/profil?info=reponses');
  assert.equal(db.get('SELECT COUNT(*) n FROM answers WHERE user_id = ?', her.id).n, 2);
  const text = await (await call(me.cookie, `/membres/${her.id}`)).text();
  assert.ok(text.includes('&lt;b&gt;Fufu') && text.includes('Numéro vérifié'));
});

test('aimer une réponse ouvre la conversation avec cette réponse', async () => {
  const me = await join();
  const her = await join(woman);
  await call(her.cookie, '/profil/reponses', { question0: 'plat', answer0: 'Le fufu du dimanche' });
  assert.equal((await call(me.cookie, '/swipe', { id: her.id, question: 'voyage' })).status, 404);
  assert.match((await call(me.cookie, '/swipe', { id: her.id, question: 'plat' })).headers.get('location'), /^\/decouvrir/);
  const chat = (await call(her.cookie, '/swipe', { id: me.id, kind: 'like' })).headers.get('location').replace('/match/', '/messages/');
  const text = await (await call(her.cookie, chat)).text();
  assert.ok(text.includes('Test a aimé votre réponse') && text.includes('Le fufu du dimanche'));
  assert.ok((await (await call(me.cookie, chat)).text()).includes('Vous avez aimé la réponse de Elle'));
});

test('essai privé : rien sans mot de passe, codes affichés, réinitialisation fermée', async () => {
  const sitePassword = 'mot-de-passe-essai';
  const app = createApp(db, { ...config, dataDir: dir, production: true, sitePassword }, fakeSms).listen(0);
  await new Promise((r) => app.once('listening', r));
  const origin = `http://127.0.0.1:${app.address().port}`;
  const go = (cookie, url, data) => fetch(origin + url, {
    redirect: 'manual', method: data ? 'POST' : 'GET', headers: { cookie, ...(data && { origin }) }, body: data && new URLSearchParams(data),
  });
  try {
    for (const url of ['/', '/inscription', '/connexion', '/photos/1', '/admin', '/nimporte']) {
      const res = await go('', url);
      assert.equal(res.status, 401, url);
      assert.match(res.headers.get('x-robots-tag'), /noindex/);
    }
    assert.equal((await go('', '/connexion', { phone: '90000001', password: 'x' })).status, 401);
    assert.equal((await go('rt_acces=' + '0'.repeat(64), '/')).status, 401);
    assert.equal((await go('', '/sante')).status, 200);
    assert.equal((await go('', '/acces', { password: 'mauvais' })).status, 401);
    const ok = await go('', '/acces', { password: sitePassword });
    assert.equal(ok.status, 303);
    assert.match(ok.headers.get('set-cookie'), /HttpOnly; Secure/);
    const access = ok.headers.get('set-cookie').split(';')[0];
    assert.ok((await (await go(access, '/')).text()).includes('Version d’essai'));

    const me = await join({}, false);
    const both = `${access}; ${me.cookie}`;
    assert.ok((await (await go(both, '/verification/envoyer', {})).text()).includes('Mode test'));
    const sent = codesFor(me.phone).length;
    const forgot = await (await go(access, '/mot-de-passe-oublie', { phone: me.phone })).text();
    assert.ok(forgot.includes('Pendant l’essai') && codesFor(me.phone).length === sent);
    await go(access, '/nouveau-mot-de-passe', { phone: me.phone, code: '000000', password: 'nouveaumdp1' });
    assert.ok((await go(both, '/profil')).status === 200);

    let status;
    for (let i = 0; i < 16; i++) status = (await go('', '/acces', { password: 'mauvais' })).status;
    assert.equal(status, 429);
  } finally {
    app.closeAllConnections();
    app.close();
  }
});

const script = (name, args, env) => spawnSync(process.execPath, [`scripts/${name}.js`, ...args], { encoding: 'utf8', env: { ...process.env, ...env } });

test('réglages de production : public fermé par défaut, essai ouvert, mot de passe court refusé', () => {
  const read = (env) => spawnSync(process.execPath, ['--input-type=module', '-e', "import {config as c} from './src/config.js'; console.log(c.paymentMode, c.smsMode, c.host)"],
    { encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production', ...env } });
  assert.equal(read({ SITE_PASSWORD: '' }).stdout.trim(), 'off off 127.0.0.1');
  assert.equal(read({ SITE_PASSWORD: 'assez-long-ici' }).stdout.trim(), 'demo test 127.0.0.1');
  assert.notEqual(read({ SITE_PASSWORD: 'court' }).status, 0);
});

test('sauvegarde et restauration, profils d’exemple et mot de passe provisoire', () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-'));
  const env = { DATA_DIR: data, BACKUP_DIR: path.join(data, 'copies'), NODE_ENV: 'production', SITE_PASSWORD: 'mot-de-passe-essai' };
  const count = () => { const d = openDb(data); const { n } = d.get('SELECT COUNT(*) n FROM users'); d.close(); return n; };
  try {
    assert.notEqual(script('seed', [], { ...env, SITE_PASSWORD: '' }).status, 0);
    assert.equal(script('seed', [], env).status, 0);
    assert.equal(count(), 8, 'pas de compte administrateur connu en ligne');
    const photos = fs.readdirSync(path.join(data, 'uploads')).length;

    const saved = script('backup', [], env);
    assert.equal(saved.status, 0, saved.stderr);
    const archive = saved.stdout.trim().split(/\r?\n/).at(-1);
    const d = openDb(data); d.run('DELETE FROM users'); d.close();
    fs.rmSync(path.join(data, 'uploads'), { recursive: true });

    const bad = path.join(data, 'faux.tar.gz');
    fs.writeFileSync(bad, 'rien');
    assert.notEqual(script('restore', [bad], env).status, 0);
    assert.equal(count(), 0, 'une archive abîmée ne change rien');
    const restored = script('restore', [archive], env);
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(count(), 8);
    assert.equal(fs.readdirSync(path.join(data, 'uploads')).length, photos);

    assert.match(script('new-password', ['90000001'], env).stdout, /: [a-z0-9]{12}\s*$/);
    assert.equal(script('new-password', ['99999999'], env).status, 1);
  } finally {
    fs.rmSync(data, { recursive: true, force: true });
  }
});

// ---------- Étape 1 : fonctions inspirées des grandes applications ----------
const premium = (id) => db.run('UPDATE users SET premium_until = ? WHERE id = ?', Date.now() + 864e5, id);
const page = async (cookie, url) => (await call(cookie, url)).text();

test('profil détaillé : valeurs contrôlées, affichées, et recherche par critères', async () => {
  const me = await join({ city: 'Bassar' });
  const her = await join({ ...woman, name: 'Détaillée', city: 'Bassar' });
  const base = { name: 'Détaillée', city: 'Bassar', intent: 'mariage', bio: '' };
  const save = (extra) => call(her.cookie, '/profil', new URLSearchParams([...Object.entries(base), ...extra]));
  assert.equal((await save([['height', '99']])).status, 400);
  assert.equal((await save([['job', 'Appelez le 90123456']])).status, 400);
  assert.equal((await save(['cuisine', 'musique', 'danse', 'football', 'sport', 'lecture', 'mode'].map((i) => ['interests', i]))).status, 400);
  const ok = await save([['height', '172'], ['job', 'Pharmacienne'], ['religion', 'musulman'], ['children', 'aucun'],
    ['education', 'master'], ['languages', 'fr'], ['languages', 'kabiye'], ['languages', 'pirate'], ['interests', 'lecture']]);
  assert.equal(ok.status, 303);
  const u = db.get('SELECT * FROM users WHERE id = ?', her.id);
  assert.deepEqual([u.height, u.religion, u.education, u.languages, u.interests], [172, 'musulman', 'master', 'fr,kabiye', 'lecture']);
  const text = await page(me.cookie, `/membres/${her.id}`);
  assert.ok(text.includes('1,72 m') && text.includes('Pharmacienne') && text.includes('Kabiyè') && text.includes('Master ou plus'));
  const found = async (q) => (await page(me.cookie, `/decouvrir?ville=Bassar&${q}`)).includes('Détaillée');
  assert.equal(await found('religion=musulman&etudes=master&interet=lecture&taille=170&verifie=1'), true);
  assert.equal(await found('religion=catholique'), false);
  assert.equal(await found('taille=180'), false);
  assert.equal(await found('interet=cuisine'), false);
  assert.equal(await found('photo=1'), false);
  assert.equal(await found("religion=x' OR 1=1 --"), true); // critère inconnu : ignoré
});

test('super like : un par jour sans Premium, montré en premier, et écran de match', async () => {
  const me = await join({ city: 'Vogan' });
  const [first, second] = [await join({ ...woman, city: 'Vogan' }), await join({ ...woman, city: 'Vogan' })];
  assert.match((await call(me.cookie, '/swipe', { id: second.id, kind: 'super' })).headers.get('location'), /^\/decouvrir/);
  assert.equal((await call(me.cookie, '/swipe', { id: first.id, kind: 'super' })).headers.get('location'), '/premium?info=superlimite');
  assert.equal(pushed.at(-1).userId, second.id);
  // Elle voit d'abord celui qui lui a fait un super like, avec le badge.
  const text = await page(second.cookie, '/decouvrir?ville=Vogan');
  assert.ok(text.includes(`name="id" value="${me.id}"`) && text.includes('Vous a fait un super like'));
  const res = await call(second.cookie, '/swipe', { id: me.id, kind: 'like' });
  const matchUrl = res.headers.get('location');
  assert.match(matchUrl, /^\/match\/\d+$/);
  assert.ok((await page(me.cookie, matchUrl)).includes('C’est un match'));
  assert.equal((await call(first.cookie, matchUrl)).status, 404);
  assert.equal(pushed.at(-1).userId, me.id);
  assert.equal(pushed.at(-1).title, 'Nouveau match !');
  premium(me.id);
  assert.match((await call(me.cookie, '/swipe', { id: first.id, kind: 'super' })).headers.get('location'), /^\/decouvrir/);
});

test('retour en arrière et Boost réservés à Premium', async () => {
  const me = await join({ city: 'Tchamba' });
  const her = await join({ ...woman, name: 'Revenante', city: 'Tchamba' });
  await call(me.cookie, '/swipe', { id: her.id, kind: 'pass' });
  assert.ok(!(await page(me.cookie, '/decouvrir?ville=Tchamba')).includes('Revenante'));
  assert.equal((await call(me.cookie, '/swipe/retour', {})).headers.get('location'), '/premium?info=premium');
  assert.equal((await call(me.cookie, '/boost', {})).headers.get('location'), '/premium?info=premium');
  premium(me.id);
  const back = (await call(me.cookie, '/swipe/retour', {})).headers.get('location');
  assert.equal(back, `/decouvrir?revoir=${her.id}`);
  assert.ok((await page(me.cookie, back)).includes('Revenante'));
  assert.equal((await call(me.cookie, '/boost', {})).headers.get('location'), '/decouvrir?info=boost');
  assert.equal((await call(me.cookie, '/boost', {})).headers.get('location'), '/decouvrir?info=boostattente');
  // Un profil en Boost passe devant les autres.
  const viewer = await join({ ...woman, city: 'Tchamba' });
  const other = await join({ city: 'Tchamba' });
  db.run('UPDATE users SET last_seen = ? WHERE id = ?', Date.now() + 1000, other.id);
  assert.ok((await page(viewer.cookie, '/decouvrir?ville=Tchamba')).includes(`name="id" value="${me.id}"`));
});

test('visites du profil : nombre sans Premium, noms avec Premium, jamais les bloqués', async () => {
  const me = await join();
  const visitor = await join({ ...woman, name: 'Visiteuse' });
  await call(visitor.cookie, `/membres/${me.id}`);
  await call(visitor.cookie, `/membres/${me.id}`);
  let text = await page(me.cookie, '/visites');
  assert.ok(text.includes('1 personne a regardé votre profil') && !text.includes('Visiteuse'));
  premium(me.id);
  assert.ok((await page(me.cookie, '/visites')).includes('Visiteuse'));
  await call(me.cookie, `/membres/${visitor.id}/bloquer`, {});
  text = await page(me.cookie, '/visites');
  assert.ok(!text.includes('Visiteuse'));
});

test('favoris : ajouter, retirer, et rien pour un profil invisible', async () => {
  const me = await join();
  const her = await join({ ...woman, name: 'Préférée' });
  const toggle = () => call(me.cookie, `/membres/${her.id}/favori`, { from: 'favoris' });
  assert.equal((await toggle()).headers.get('location'), '/favoris');
  assert.ok((await page(me.cookie, '/favoris')).includes('Préférée'));
  await toggle();
  assert.ok(!(await page(me.cookie, '/favoris')).includes('Préférée'));
  const man = await join();
  assert.equal((await call(me.cookie, `/membres/${man.id}/favori`, {})).status, 404);
});

test('photos dans les messages, accusé de lecture et notification', async () => {
  const { a, b, chat } = await pair();
  const up = (who, body) => call(who.cookie, `${chat}/photos`, body, { 'content-type': 'image/jpeg' });
  assert.equal((await up(a, Buffer.alloc(300))).status, 400);
  assert.equal((await up(a, jpeg)).status, 200);
  assert.equal(pushed.at(-1).userId, b.id);
  assert.ok(!pushed.at(-1).body.includes('GPS'));
  const msg = db.get('SELECT * FROM messages WHERE sender_id = ? AND image IS NOT NULL', a.id);
  const file = path.join(dir, 'uploads', msg.image);
  assert.ok(!fs.readFileSync(file).includes('GPS-SECRET'));
  const url = `${chat}/photos/${msg.id}`;
  assert.equal((await call(b.cookie, url)).status, 200);
  const intruder = await join();
  assert.equal((await call(intruder.cookie, url)).status, 404);
  assert.equal((await up(intruder, jpeg)).status, 404);
  await call(a.cookie, chat, { body: 'Tu as vu ?' });
  const poll = async (who) => (await call(who.cookie, `${chat}/nouveaux?apres=0`)).json();
  assert.equal((await poll(a)).seen, null);
  await poll(b);
  const mine = await poll(a);
  assert.equal(mine.seen, mine.messages.at(-1).id);
  assert.equal(mine.messages[0].image, url);
  // La suppression du compte efface aussi les photos envoyées.
  await call(a.cookie, '/profil/supprimer', { password: 'motdepasse1' });
  assert.ok(!fs.existsSync(file));
});

test('en ligne : affiché seulement si la personne l’accepte', async () => {
  const me = await join();
  const her = await join({ ...woman, name: 'Discrète' });
  await call(her.cookie, '/profil');
  assert.ok((await page(me.cookie, `/membres/${her.id}`)).includes('En ligne'));
  assert.equal((await call(her.cookie, '/profil/options', {})).headers.get('location'), '/profil?info=options');
  assert.ok(!(await page(me.cookie, `/membres/${her.id}`)).includes('En ligne'));
});

test('notifications : seuls les vrais services de notification sont acceptés', async () => {
  const me = await join();
  const sub = (endpoint) => call(me.cookie, '/notifications', Buffer.from(JSON.stringify({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } })), { 'content-type': 'application/json' });
  for (const bad of ['http://fcm.googleapis.com/x', 'https://169.254.169.254/latest', 'https://fcm.googleapis.com.pirate.example/x', 'https://localhost:3000/', 'https://fcm.googleapis.com:8443/x']) {
    assert.equal((await sub(bad)).status, 400, bad);
  }
  assert.equal((await sub('https://fcm.googleapis.com/fcm/send/abc')).status, 200);
  assert.equal(db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', me.id).n, 1);
  await call(me.cookie, '/notifications/retirer', Buffer.from(JSON.stringify({ endpoint: 'https://fcm.googleapis.com/fcm/send/abc' })), { 'content-type': 'application/json' });
  assert.equal(db.get('SELECT COUNT(*) n FROM push_subscriptions WHERE user_id = ?', me.id).n, 0);
  assert.equal((await call('', '/notifications', Buffer.from('{}'), { 'content-type': 'application/json' })).status, 303);
});

test('application installable : manifeste, icônes et service worker', async () => {
  const manifest = await (await call('', '/manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
  for (const icon of manifest.icons) assert.equal((await call('', icon.src)).headers.get('content-type'), 'image/png');
  const sw = await call('', '/sw.js');
  assert.equal(sw.headers.get('cache-control'), 'no-cache');
  assert.ok((await page('', '/')).includes('rel="manifest"'));
});

// ---------- Tableau de bord de l'administration ----------
async function boss() {
  const b = await join();
  db.run("UPDATE users SET role = 'admin' WHERE id = ?", b.id);
  return b;
}

test('administration : chaque page s’ouvre pour l’équipe, et reste introuvable pour les membres', async () => {
  const [b, me] = [await boss(), await join()];
  for (const url of ['/admin', '/admin?jours=7&mesure=ventes', '/admin?jours=toString&mesure=constructor', '/admin/membres', `/admin/membres/${me.id}`, '/admin/photos', '/admin/signalements', '/admin/signalements?etat=classes', '/admin/paiements', '/admin/reglages']) {
    assert.equal((await call(b.cookie, url)).status, 200, url);
    assert.equal((await call(me.cookie, url)).status, 404, url);
  }
  assert.equal((await call(b.cookie, `/admin/membres/${b.id}`)).status, 404);
  assert.ok(!(await page(b.cookie, `/admin/membres/${me.id}`)).includes('scrypt'));
});

test('administration : courbes jour par jour et comparaison avec la période d’avant', () => {
  const at = (d) => Date.UTC(2031, 0, d, 12);
  const other = openDb(fs.mkdtempSync(path.join(dir, 'courbe-')));
  const pay = (ref, t, provider = 'operateur') => other.run("INSERT INTO payments (reference, plan, amount, provider, status, created_at, paid_at) VALUES (?, 'mois', 1500, ?, 'paid', ?, ?)", ref, provider, t, t);
  pay('a', at(20)); pay('b', at(20)); pay('c', at(14)); pay('d', at(13)); pay('e', at(20), 'demo'); pay('f', at(6));
  const s = series(other, 'ventes', 7, at(20));
  other.close();
  assert.deepEqual(s.points.map((p) => p.n), [1500, 0, 0, 0, 0, 0, 3000]);
  assert.equal(s.total, 4500);
  assert.equal(s.previous, 1500); // le 13, mais pas le 6
});

test('administration : recherche par nom, ville ou numéro, sans se tromper avec % ou une apostrophe', async () => {
  const b = await boss();
  const her = await join({ ...woman, name: 'Zénabou', city: 'Dapaong' });
  const found = async (q) => (await page(b.cookie, `/admin/membres?q=${encodeURIComponent(q)}`)).includes(`/admin/membres/${her.id}"`);
  assert.equal(await found('nabou'), true);
  assert.equal(await found('dapaong'), true);
  assert.equal(await found(`${her.phone.slice(0, 4)} ${her.phone.slice(4)}`), true);
  assert.equal(await found('%'), false);
  assert.equal(await found("' OR 1=1 --"), false);
  db.run('UPDATE users SET phone_verified_at = NULL WHERE id = ?', her.id);
  assert.ok((await page(b.cookie, '/admin/membres?filtre=verifier&q=nabou')).includes('Zénabou'));
  assert.ok(!(await page(b.cookie, '/admin/membres?filtre=premium&q=nabou')).includes('Zénabou'));
});

test('signaler un message : l’équipe est alertée et ne voit que ce message', async () => {
  const b = await boss();
  const { a, b: her, chat } = await pair();
  await call(a.cookie, chat, { body: 'Un secret entre nous' });
  await call(a.cookie, chat, { body: 'Envoie-moi 20 000 F' });
  await call(her.cookie, chat, { body: 'Ma réponse' });
  const idOf = (body) => db.get('SELECT id FROM messages WHERE body = ? ORDER BY id DESC', body).id;
  const bad = idOf('Envoie-moi 20 000 F');
  const url = `${chat}/signaler/${bad}`;
  assert.equal((await call(her.cookie, `${chat}/signaler/${idOf('Ma réponse')}`)).status, 404);
  assert.equal((await call((await join()).cookie, url)).status, 404);
  assert.ok((await page(her.cookie, url)).includes('Envoie-moi 20 000 F'));
  assert.equal((await call(her.cookie, url, { reason: 'argent' })).status, 303);
  assert.ok(pushed.some((p) => p.userId === b.id && p.title === 'Nouveau signalement'));
  const text = await page(b.cookie, '/admin/signalements');
  assert.ok(text.includes('Envoie-moi 20 000 F') && !text.includes('Un secret entre nous'));
  assert.equal((await call(a.cookie, chat)).status, 404);
});

test('photo signalée visible par l’équipe seulement, puis effacée avec le compte', async () => {
  const b = await boss();
  const { a, b: her, chat } = await pair();
  await call(a.cookie, `${chat}/photos`, jpeg, { 'content-type': 'image/jpeg' });
  const mid = db.get('SELECT id FROM messages WHERE sender_id = ?', a.id).id;
  await call(her.cookie, `${chat}/signaler/${mid}`, { reason: 'photo' });
  const url = `/admin/signalements/${db.get('SELECT id FROM reports WHERE message_id = ?', mid).id}/photo`;
  assert.equal((await call(b.cookie, url)).status, 200);
  assert.equal((await call(her.cookie, url)).status, 404);
  await call(a.cookie, '/profil/supprimer', { password: 'motdepasse1' });
  assert.equal((await call(b.cookie, url)).status, 404);
});

test('administration : alerte photo, retrait d’une photo visible, retour limité à l’administration', async () => {
  const [b, me] = [await boss(), await join()];
  await call(me.cookie, '/photos', jpeg, { 'content-type': 'image/jpeg' });
  assert.ok(pushed.some((p) => p.userId === b.id && p.url === '/admin/photos'));
  const photo = db.get('SELECT * FROM photos WHERE user_id = ?', me.id);
  const act = (action, retour) => call(b.cookie, `/admin/photos/${photo.id}`, { action, retour });
  assert.equal((await act('remove', '//pirate.example')).headers.get('location'), '/admin/photos');
  assert.ok(db.get('SELECT 1 FROM photos WHERE id = ?', photo.id)); // pas encore validée : rien à retirer
  assert.equal((await act('approve', `/admin/membres/${me.id}`)).headers.get('location'), `/admin/membres/${me.id}`);
  await act('remove', '/admin.pirate.example');
  assert.ok(!db.get('SELECT 1 FROM photos WHERE id = ?', photo.id));
  assert.ok(!fs.existsSync(path.join(dir, 'uploads', photo.filename)));
});
