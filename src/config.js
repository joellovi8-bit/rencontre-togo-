import path from 'node:path';

const production = process.env.NODE_ENV === 'production';

export const config = {
  appName: process.env.APP_NAME || 'Rencontre Togo',
  production,
  port: Number(process.env.PORT || 3000),
  dataDir: path.resolve(process.env.DATA_DIR || 'data'),
  // Le paiement de démonstration n'est jamais possible en production.
  paymentMode: production ? 'off' : process.env.PAYMENT_MODE || 'demo',
  // Même règle pour les SMS de test : sans prestataire, rien ne part en production.
  smsMode: production ? 'off' : process.env.SMS_MODE || 'test',
  smsPerNumberPerDay: 3,
  smsPerDay: Number(process.env.SMS_PER_DAY || 200),
  trustProxy: process.env.TRUST_PROXY === '1',
  freeLikesPerDay: 10,
  maxPhotos: 3,
};

// Tarifs proposés, en francs CFA. À ajuster avant le lancement.
export const PLANS = {
  semaine: { label: '1 semaine', days: 7, amount: 500 },
  mois: { label: '1 mois', days: 30, amount: 1500 },
  trimestre: { label: '3 mois', days: 90, amount: 3500 },
};

export const CITIES = [
  'Lomé', 'Agoè-Nyivé', 'Aného', 'Atakpamé', 'Bassar', 'Dapaong', 'Kara', 'Kpalimé',
  'Mango', 'Notsè', 'Sokodé', 'Tabligbo', 'Tchamba', 'Tsévié', 'Vogan', 'Autre ville', 'Diaspora',
];

export const INTENTS = {
  mariage: 'Mariage',
  serieux: 'Relation sérieuse',
  amitie: 'Amitié d’abord',
};

export const REPORT_REASONS = {
  faux: 'Faux profil',
  argent: 'Demande d’argent ou arnaque',
  harcelement: 'Harcèlement ou menaces',
  photo: 'Photo choquante ou volée',
  mineur: 'Personne mineure',
  autre: 'Autre raison',
};
