// Notifications sur le téléphone (Web Push), même quand le site est fermé.
import { generateVAPIDKeys, sendNotification } from 'web-push';

// Le serveur envoie une requête à l'adresse donnée par le navigateur : on
// n'accepte que les services de notification connus, jamais une adresse quelconque.
const SERVICES = [
  /^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/, /^web\.push\.apple\.com$/, /\.push\.apple\.com$/,
];
export function validEndpoint(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && !u.port && !u.username && SERVICES.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

/** Clés du site, créées au premier démarrage et gardées dans la base. */
function siteKeys(db) {
  const read = () => db.get("SELECT value FROM settings WHERE key = 'vapid'");
  if (!read()) db.run("INSERT OR IGNORE INTO settings VALUES ('vapid', ?)", JSON.stringify(generateVAPIDKeys()));
  return JSON.parse(read().value);
}

export function pushSender(db, config) {
  const keys = siteKeys(db);
  const vapidDetails = { subject: config.pushContact, publicKey: keys.publicKey, privateKey: keys.privateKey };
  async function deliver(userId, message) {
    const subs = db.all('SELECT * FROM push_subscriptions WHERE user_id = ?', userId);
    await Promise.all(subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(message),
          { vapidDetails, TTL: 86400, timeout: 10000, urgency: 'high' });
      } catch (err) {
        // 404 ou 410 : le téléphone a retiré l'autorisation.
        if ([404, 410].includes(err.statusCode)) db.run('DELETE FROM push_subscriptions WHERE id = ?', s.id);
        else console.error('Notification non envoyée :', err.statusCode || err.message);
      }
    }));
  }
  return {
    publicKey: keys.publicKey,
    // N'attend pas : une notification lente ne doit pas ralentir la page.
    send: (userId, message) => { deliver(userId, message).catch((err) => console.error(err)); },
  };
}
