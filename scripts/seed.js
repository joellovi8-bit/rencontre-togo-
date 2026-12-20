// Profils fictifs pour essayer le site, sur un PC ou pendant l'essai privé. Refusé sur le site public.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { yearsAgo } from '../src/util.js';

const trial = config.production && config.sitePassword;
if (config.production && !trial) throw new Error('Les données de démonstration sont interdites en production.');

// En ligne, personne ne doit pouvoir entrer dans ces comptes : le mot de passe est aléatoire.
const DEMO_PASSWORD = trial ? randomBytes(32).toString('hex') : 'demo-togo-2026';
const people = [
  ['Afi', 27, 'femme', 'Lomé', 'mariage', 'Institutrice. J’aime cuisiner, chanter à la chorale et les longues discussions.'],
  ['Kossi', 32, 'homme', 'Lomé', 'serieux', 'Technicien réseau. Football le dimanche, calme le reste de la semaine.'],
  ['Essi', 24, 'femme', 'Kpalimé', 'serieux', 'Étudiante en gestion, née entre les montagnes et les cascades.'],
  ['Yao', 38, 'homme', 'Kara', 'mariage', 'Commerçant, un enfant. Je cherche une relation simple et sincère.'],
  ['Abla', 34, 'femme', 'Tsévié', 'mariage', 'Couturière à mon compte. Je cherche quelqu’un de patient.'],
  ['Kodjo', 29, 'homme', 'Sokodé', 'amitie', 'Photographe. Toujours partant pour découvrir le pays.'],
  ['Akouvi', 30, 'femme', 'Diaspora', 'serieux', 'Infirmière à Lyon, je rentre au pays deux fois par an.'],
  ['Komlan', 41, 'homme', 'Diaspora', 'mariage', 'Ingénieur à Bruxelles, avec un projet de retour à Lomé.'],
];

const answers = {
  Afi: { dimanche: 'La messe, un bon fufu, puis la plage avec les cousins.', craque: 'Quelqu’un qui tient parole.', plat: 'L’ademe de ma mère. Elle dit que le sien est meilleur.' },
  Kossi: { dimanche: 'Un match le matin, une sieste, puis un film à la maison.', rire: 'Mes propres blagues, malheureusement.', projet: 'Ouvrir mon petit atelier de réparation.' },
  Essi: { endroit: 'La cascade de Womé, tôt le matin, sans personne.', defaut: 'Je chante faux, mais avec conviction.', entente: 'Tu aimes marcher longtemps.' },
  Yao: { valeur: 'La franchise, même quand elle dérange.', famille: 'Qu’il travaille trop, mais qu’il est toujours là.', plat: 'Le poulet braisé du samedi.' },
  Abla: { craque: 'Un homme bien habillé. Déformation professionnelle.', projet: 'Former deux apprenties et agrandir l’atelier.', valeur: 'Le respect, dans les petites choses.' },
  Kodjo: { voyage: 'Tout le Togo en moto, du nord jusqu’à l’océan.', entente: 'Tu ris même quand il pleut.', endroit: 'Les tatas du Koutammakou au lever du jour.' },
  Akouvi: { pays: 'Le bruit du marché et les blagues de ma tante.', projet: 'Un projet à deux, ici ou là-bas.', dimanche: 'Un appel vidéo de deux heures avec toute la famille.' },
  Komlan: { pays: 'La mer, et le pain chaud du matin.', famille: 'Que je reviens toujours avec trop de valises.', craque: 'Une femme qui a son avis sur tout.' },
};
// Détails du profil : taille, métier, religion, enfants, études, langues, centres d'intérêt.
const details = {
  Afi: [163, 'Institutrice', 'catholique', 'aucun', 'licence', 'fr,ewe,mina', 'cuisine,musique,foi,famille'],
  Kossi: [178, 'Technicien réseau', 'protestant', 'aucun', 'bac2', 'fr,ewe,en', 'football,technologie,cinema'],
  Essi: [167, 'Étudiante en gestion', 'evangelique', 'aucun', 'bac', 'fr,ewe', 'nature,danse,musique,mode'],
  Yao: [181, 'Commerçant', 'musulman', 'maison', 'secondaire', 'fr,kabiye,tem', 'entreprise,famille,football'],
  Abla: [160, 'Couturière', 'catholique', 'ailleurs', 'metier', 'fr,mina', 'mode,cuisine,foi'],
  Kodjo: [175, 'Photographe', 'aucune', 'aucun', 'licence', 'fr,tem,en', 'photo,voyage,nature'],
  Akouvi: [170, 'Infirmière', 'catholique', 'aucun', 'licence', 'fr,ewe,en', 'voyage,lecture,famille'],
  Komlan: [184, 'Ingénieur', 'protestant', 'aucun', 'master', 'fr,ewe,en', 'technologie,lecture,entreprise'],
};
const portraits = fileURLToPath(new URL('./demo-photos/', import.meta.url));

const db = openDb(config.dataDir);
// Membres : 90000001 à 90000008. Administration : 90000099.
const phoneOf = (i) => `+2289000000${i + 1}`;
if (!db.get("SELECT 1 FROM users WHERE phone BETWEEN '+22890000001' AND '+22890000008' LIMIT 1")) {
  const hash = await hashPassword(DEMO_PASSWORD);
  const add = (phone, [name, age, gender, city, intent, bio], role) => db.run(
    `INSERT INTO users (phone, password_hash, name, birthdate, gender, seeking, city, intent, bio, role, created_at, last_seen, phone_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    phone, hash, name, yearsAgo(age), gender, gender === 'homme' ? 'femme' : 'homme', city, intent, bio, role, Date.now(), Date.now(),
    name === 'Kodjo' ? null : Date.now(),
  );
  // Kodjo (90000006) n'a pas vérifié son numéro, pour essayer cette étape.
  people.forEach((p, i) => add(phoneOf(i), p, 'member'));
  if (!trial) add('+22890000099', ['Admin', 30, 'homme', 'Lomé', 'amitie', ''], 'admin');
  // Afi et Essi ont déjà aimé une réponse de Kossi (90000002).
  db.run("INSERT INTO swipes (from_id, to_id, kind, created_at, question) SELECT id, (SELECT id FROM users WHERE phone = '+22890000002'), 'like', ?, 'rire' FROM users WHERE phone IN ('+22890000001', '+22890000003')", Date.now());
}
// Complète les comptes de démonstration qui n'ont pas encore de réponses ou de photo.
let completed = 0;
people.forEach(([name], i) => {
  const user = db.get('SELECT id FROM users WHERE phone = ? AND name = ?', phoneOf(i), name);
  if (!user) return;
  if (!db.get('SELECT 1 FROM answers WHERE user_id = ?', user.id)) {
    Object.entries(answers[name]).forEach(([q, a], n) => db.run('INSERT INTO answers VALUES (?, ?, ?, ?)', user.id, q, a, n));
    if (name !== 'Kodjo') db.run('UPDATE users SET phone_verified_at = COALESCE(phone_verified_at, ?) WHERE id = ?', Date.now(), user.id);
    completed += 1;
  }
  db.run(`UPDATE users SET height = ?, job = ?, religion = ?, children = ?, education = ?, languages = ?, interests = ?
    WHERE id = ? AND height IS NULL`, ...details[name], user.id);
  if (!db.get('SELECT 1 FROM photos WHERE user_id = ? AND status = \'approved\'', user.id)) {
    const filename = `${randomBytes(16).toString('hex')}.jpg`;
    fs.copyFileSync(path.join(portraits, `${name.toLowerCase()}.jpg`), path.join(config.dataDir, 'uploads', filename));
    db.run("INSERT INTO photos (user_id, filename, status, created_at) VALUES (?, ?, 'approved', ?)", user.id, filename, Date.now());
  }
});
console.log(completed ? `${completed} profils de démonstration prêts.${trial ? '' : ' Numéros et mot de passe : voir scripts/seed.js.'}` : 'Rien à ajouter.');
db.close();
