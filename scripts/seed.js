// Profils fictifs pour essayer le site en local. Refusé en production.
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { hashPassword } from '../src/auth.js';
import { yearsAgo } from '../src/util.js';

if (config.production) throw new Error('Les données de démonstration sont interdites en production.');

const DEMO_PASSWORD = 'demo-togo-2026';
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

const db = openDb(config.dataDir);
if (db.get('SELECT 1 FROM users LIMIT 1')) {
  console.log('La base contient déjà des comptes : rien n’a été ajouté.');
} else {
  const hash = await hashPassword(DEMO_PASSWORD);
  const add = (phone, [name, age, gender, city, intent, bio], role) => db.run(
    `INSERT INTO users (phone, password_hash, name, birthdate, gender, seeking, city, intent, bio, role, created_at, last_seen, phone_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    phone, hash, name, yearsAgo(age), gender, gender === 'homme' ? 'femme' : 'homme', city, intent, bio, role, Date.now(), Date.now(),
    name === 'Kodjo' ? null : Date.now(),
  );
  // Membres : 90000001 à 90000008. Administration : 90000099.
  // Kodjo (90000006) n'a pas vérifié son numéro, pour essayer cette étape.
  people.forEach((p, i) => add(`+2289000000${i + 1}`, p, 'member'));
  add('+22890000099', ['Admin', 30, 'homme', 'Lomé', 'amitie', ''], 'admin');
  // Afi et Essi ont déjà aimé Kossi (90000002).
  db.run("INSERT INTO swipes SELECT id, 2, 'like', ? FROM users WHERE name IN ('Afi', 'Essi')", Date.now());
  console.log('Comptes de démonstration créés. Numéros et mot de passe : voir scripts/seed.js.');
}
db.close();
