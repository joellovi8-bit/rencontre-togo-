// Remet une sauvegarde en place. Le site doit être arrêté : npm run restore -- archive.tar.gz
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';

if (!process.argv[2]) throw new Error('Indiquez le fichier de sauvegarde.');
const archive = path.resolve(process.argv[2]);
const data = config.dataDir;
const work = path.join(data, 'restauration.encours');
fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true, mode: 0o700 });
try {
  fs.copyFileSync(archive, path.join(work, 'a.tar.gz'));
  if (spawnSync('tar', ['-xzf', 'a.tar.gz'], { cwd: work, stdio: 'inherit' }).status !== 0) throw new Error('Archive illisible : rien n’a été changé.');
  // On vérifie la copie avant de toucher aux données actuelles.
  const db = new DatabaseSync(path.join(work, 'rencontre.db'), { readOnly: true });
  let members;
  try {
    if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('Sauvegarde abîmée : rien n’a été changé.');
    members = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  } finally { db.close(); }
  if (!fs.existsSync(path.join(work, 'uploads'))) throw new Error('Sauvegarde incomplète : rien n’a été changé.');

  const old = path.join(data, `avant-restauration-${Date.now()}`);
  fs.mkdirSync(old, { mode: 0o700 });
  for (const f of ['rencontre.db', 'rencontre.db-wal', 'rencontre.db-shm', 'uploads']) {
    if (fs.existsSync(path.join(data, f))) fs.renameSync(path.join(data, f), path.join(old, f));
  }
  for (const f of ['rencontre.db', 'uploads']) fs.renameSync(path.join(work, f), path.join(data, f));
  console.log(`Sauvegarde remise en place : ${members} comptes. Anciennes données gardées dans ${old}`);
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
