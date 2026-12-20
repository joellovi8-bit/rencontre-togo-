# Rencontre Togo

Plateforme de rencontres pour célibataires au Togo et dans la diaspora : site web pensé pour le téléphone, gratuit, avec un abonnement Premium.

## Lancer le site

Il faut Node.js 22.13 ou plus récent.

```
npm install
npm run seed
npm start
```

Le site s'ouvre sur http://localhost:3000. `npm run seed` crée des profils fictifs ; leurs numéros et leur mot de passe sont dans `scripts/seed.js`. Les données sont dans `data/`, qui n'est pas envoyé sur GitHub.

`npm test` lance les tests. `npm run make-admin -- 90000000` donne l'accès à l'administration à un compte existant.

## Mettre en ligne

Le guide pas à pas est dans [deploy/GUIDE.md](deploy/GUIDE.md) : un serveur Ubuntu, une installation automatique, des sauvegardes chaque nuit et un mot de passe d'entrée pendant l'essai.

## Réglages (variables d'environnement)

| Nom | Rôle |
| --- | --- |
| `NODE_ENV=production` | Cookies sécurisés (HTTPS obligatoire), paiement de démonstration et SMS de test coupés |
| `SITE_PASSWORD` | Essai privé : mot de passe exigé pour entrer, SMS et paiement simulés même en production |
| `PUSH_CONTACT` | Adresse de contact jointe aux notifications (ex. `https://monsite.tg`), exigée par les services de notification. L’installateur la remplit |
| `BACKUP_DIR` | Dossier des sauvegardes |
| `PORT`, `DATA_DIR` | Port et dossier des données |
| `SMS_PER_DAY` | Nombre maximum de SMS par jour pour tout le site (200 par défaut), pour limiter les frais |
| `TRUST_PROXY=1` | À mettre derrière un proxy (Nginx, Caddy, hébergeur) |

Villes, questions des profils, tarifs et limites sont dans `src/config.js`.

## À faire avant le lancement

- [ ] Brancher un prestataire SMS dans `src/sms.js` : sans lui, personne ne peut envoyer de j'aime ni changer un mot de passe oublié en production
- [ ] Brancher un vrai paiement Mobile Money (`confirmPayment` dans `src/payments.js`)
- [ ] Faire relire la page Vie privée et écrire les conditions d'utilisation
- [ ] Louer le serveur et faire l'essai privé ([guide](deploy/GUIDE.md))
- [ ] Repartir d'une base vide à l'ouverture : les numéros vérifiés pendant l'essai ne prouvent rien
- [ ] Ajuster les tarifs
