// Copie la base et les photos dans une archive datée, sans arrêter le site.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { config } from '../src/config.js';

const KEEP = 14;
const dir = path.resolve(process.env.BACKUP_DIR || 'data/sauvegardes');
const name = new Date().toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '');
const work = path.join(dir, `${name}.encours`);

fs.mkdirSync(work, { recursive: true, mode: 0o700 });
try {
  const db = new DatabaseSync(path.join(config.dataDir, 'rencontre.db'), { readOnly: true });
  try {
    db.exec('PRAGMA busy_timeout = 10000');
    db.prepare('VACUUM INTO ?').run(path.join(work, 'rencontre.db'));
  } finally { db.close(); }
  fs.cpSync(path.join(config.dataDir, 'uploads'), path.join(work, 'uploads'), { recursive: true });
  // Chemins relatifs : tar confond « C: » avec le nom d'un autre ordinateur.
  const tar = spawnSync('tar', ['-czf', '../archive.encours', 'rencontre.db', 'uploads'], { cwd: work, stdio: 'inherit' });
  if (tar.status !== 0) throw new Error('la création de l’archive a échoué');
  fs.renameSync(path.join(dir, 'archive.encours'), path.join(dir, `${name}.tar.gz`));
} finally {
  fs.rmSync(work, { recursive: true, force: true });
  fs.rmSync(path.join(dir, 'archive.encours'), { force: true });
}
const all = fs.readdirSync(dir).filter((f) => /^\d{4}-\d\d-\d\d_\d{6}\.tar\.gz$/.test(f)).sort();
all.slice(0, -KEEP).forEach((f) => fs.rmSync(path.join(dir, f)));
console.log(path.join(dir, `${name}.tar.gz`));
