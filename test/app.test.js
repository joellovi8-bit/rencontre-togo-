import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { confirmPayment, createPayment } from '../src/payments.js';
import { ageOf, cleanJpeg, normalizePhone, yearsAgo } from '../src/util.js';

let db, server, base, dir;
let nextPhone = 90000000;

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rt-'));
  db = openDb(dir);
  server = createApp(db, { ...config, dataDir: dir, paymentMode: 'demo', freeLikesPerDay: 2 }).listen(0);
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
async function join(over) {
  const data = form(over);
  const res = await call('', '/inscription', data);
  assert.equal(res.status, 303);
  const cookie = res.headers.get('set-cookie').split(';')[0];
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
