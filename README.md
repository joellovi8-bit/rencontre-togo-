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

## Réglages (variables d'environnement)

| Nom | Rôle |
| --- | --- |
| `NODE_ENV=production` | Cookies sécurisés (HTTPS obligatoire), paiement de démonstration coupé |
| `PORT`, `DATA_DIR` | Port et dossier des données |
| `TRUST_PROXY=1` | À mettre derrière un proxy (Nginx, Caddy, hébergeur) |

Villes, tarifs et limites sont dans `src/config.js`.

## À faire avant le lancement

- [ ] Vérifier le numéro par SMS, et permettre de réinitialiser le mot de passe
- [ ] Brancher un vrai paiement Mobile Money (`confirmPayment` dans `src/payments.js`)
- [ ] Faire relire la page Vie privée et écrire les conditions d'utilisation
- [ ] Choisir un hébergement avec disque persistant et sauvegardes automatiques
- [ ] Ajuster les tarifs
