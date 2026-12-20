import path from 'node:path';

const production = process.env.NODE_ENV === 'production';
// Version d'essai : le site est en ligne, mais il faut ce mot de passe pour y entrer.
const sitePassword = process.env.SITE_PASSWORD || '';
if (sitePassword && sitePassword.length < 10) throw new Error('SITE_PASSWORD doit contenir au moins 10 caractères.');
const open = production && !sitePassword;

export const config = {
  appName: process.env.APP_NAME || 'Rencontre Togo',
  production,
  sitePassword,
  // En production, seul le serveur web du même ordinateur (Caddy) parle au site.
  host: process.env.HOST || (production ? '127.0.0.1' : undefined),
  port: Number(process.env.PORT || 3000),
  dataDir: path.resolve(process.env.DATA_DIR || 'data'),
  // Le paiement de démonstration n'est possible que sur un PC ou pendant l'essai privé.
  paymentMode: open ? 'off' : process.env.PAYMENT_MODE || 'demo',
  // Même règle pour les SMS de test : sans prestataire, rien ne part sur le site public.
  smsMode: open ? 'off' : process.env.SMS_MODE || 'test',
  smsPerNumberPerDay: 3,
  smsPerDay: Number(process.env.SMS_PER_DAY || 200),
  trustProxy: process.env.TRUST_PROXY === '1',
  freeLikesPerDay: 10,
  maxPhotos: 3,
  maxAnswers: 3,
  maxInterests: 6,
  superLikesPerDay: { free: 1, premium: 5 },
  boostMinutes: 30,
  pushContact: process.env.PUSH_CONTACT || 'mailto:contact@rencontre-togo.invalid',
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

export const QUESTIONS = {
  dimanche: 'Mon dimanche parfait',
  craque: 'Je craque pour',
  voyage: 'Le voyage dont je rêve',
  plat: 'Le plat que je réussis toujours',
  endroit: 'Mon endroit préféré',
  rire: 'Ce qui me fait rire',
  valeur: 'Ce qui compte le plus pour moi',
  defaut: 'Mon petit défaut',
  entente: 'On s’entendra si',
  famille: 'Ma famille dirait de moi',
  projet: 'Mon projet des prochaines années',
  pays: 'Ce qui me manque quand je suis loin du pays',
};

// Détails du profil, tous facultatifs. Les clés sont enregistrées, les textes affichés.
export const DETAILS = {
  religion: {
    label: 'Religion',
    options: {
      catholique: 'Catholique', protestant: 'Protestante', evangelique: 'Évangélique', musulman: 'Musulmane',
      traditionnelle: 'Religion traditionnelle', autre: 'Autre religion', aucune: 'Sans religion',
    },
  },
  children: {
    label: 'Enfants',
    options: { aucun: 'Pas d’enfant', maison: 'A des enfants, à la maison', ailleurs: 'A des enfants, pas à la maison' },
  },
  education: {
    label: 'Études',
    options: {
      secondaire: 'Secondaire', bac: 'Baccalauréat', bac2: 'BTS ou bac+2', licence: 'Licence', master: 'Master ou plus',
      metier: 'Apprentissage ou métier',
    },
  },
};

export const LANGUAGES = {
  fr: 'Français', ewe: 'Éwé', kabiye: 'Kabiyè', mina: 'Mina', tem: 'Tem', en: 'Anglais', autre: 'Autre langue',
};

export const INTERESTS = {
  cuisine: 'Cuisine', musique: 'Musique', danse: 'Danse', football: 'Football', sport: 'Sport', foi: 'Vie spirituelle',
  lecture: 'Lecture', voyage: 'Voyages', cinema: 'Films et séries', mode: 'Mode', nature: 'Nature',
  entreprise: 'Entrepreneuriat', technologie: 'Technologie', famille: 'Famille', photo: 'Photo', jeux: 'Jeux',
};

export const REPORT_REASONS = {
  faux: 'Faux profil',
  argent: 'Demande d’argent ou arnaque',
  harcelement: 'Harcèlement ou menaces',
  photo: 'Photo choquante ou volée',
  mineur: 'Personne mineure',
  autre: 'Autre raison',
};
