import { createApp } from './src/app.js';
import { config } from './src/config.js';
import { openDb } from './src/db.js';

const db = openDb(config.dataDir);
createApp(db, config).listen(config.port, () => {
  console.log(`${config.appName} : http://localhost:${config.port} (paiement : ${config.paymentMode})`);
});
