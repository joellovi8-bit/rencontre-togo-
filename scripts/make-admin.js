// Donne le rôle d'administration à un compte existant : npm run make-admin -- 90000000
import { config } from '../src/config.js';
import { openDb } from '../src/db.js';
import { normalizePhone } from '../src/util.js';

const phone = normalizePhone(process.argv[2]);
const db = openDb(config.dataDir);
const changed = phone && db.run("UPDATE users SET role = 'admin' WHERE phone = ?", phone).changes;
console.log(changed ? `${phone} administre maintenant le site.` : 'Aucun compte avec ce numéro. Inscrivez-vous d’abord sur le site.');
db.close();
process.exitCode = changed ? 0 : 1;
