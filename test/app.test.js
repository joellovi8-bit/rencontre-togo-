import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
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

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-'));
  db = openDb(dir);
  server = createApp(db, { ...config, dataDir: dir, paymentMode: 'demo', freeLikesPerDay: 2 }, fakeSms).listen(0);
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
  const res = await call('', '/inscription', data);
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
  return { a, b, chat: res.headers.get('location') };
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
  assert.match(chat, /^\/messages\/\d+$/);
  await call(a.cookie, chat, { body: '<script>alert(1)</script>' });
  const text = await (await call(b.cookie, chat)).text();
  assert.ok(text.includes('&lt;script&gt;alert(1)'));
  assert.ok(!text.includes('<script>alert'));
  const intruder = await join();
  assert.equal((await call(intruder.cookie, chat)).status, 404);
  assert.equal((await call(intruder.cookie, chat, { body: 'x' })).status, 404);
  assert.equal((await call(intruder.cookie, `${chat}/nouveaux?apres=0`)).status, 404);
  assert.equal((await (await call(b.cookie, `${chat}/nouveaux?apres=0`)).json()).length, 1);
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
  const chat = (await call(her.cookie, '/swipe', { id: me.id, kind: 'like' })).headers.get('location');
  const text = await (await call(her.cookie, chat)).text();
  assert.ok(text.includes('Test a aimé votre réponse') && text.includes('Le fufu du dimanche'));
  assert.ok((await (await call(me.cookie, chat)).text()).includes('Vous avez aimé la réponse de Elle'));
});
