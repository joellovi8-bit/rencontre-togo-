/**
 * Envoi des SMS. Pour brancher un prestataire, ajouter ici une fonction
 * async (phone, text) qui lève une erreur si l'envoi échoue, puis la choisir
 * dans smsSender. La clé d'accès se lit dans une variable d'environnement,
 * jamais dans le code : le dépôt est public.
 */
async function testSms(phone, text) {
  console.log(`[SMS de test] ${phone} : ${text}`);
}

async function noSms() {
  throw new Error('aucun prestataire SMS configuré');
}

export const smsSender = (config) => (config.smsMode === 'test' ? testSms : noSms);
