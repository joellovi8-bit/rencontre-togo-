# Mettre le site en ligne (essai privé)

Comptez une heure. À la fin, le site a une adresse publique, mais il faut un mot de passe pour y entrer.

## 1. Louer le serveur

Ouvrez le [configurateur VPS-1 d'OVH France](https://www.ovhcloud.com/fr/vps/configurator/?planCode=vps-2027-model1) : c'est le site en français qu'OVH propose aux clients du Togo. Faites ces choix :

- **Engagement :** aucun, pour pouvoir arrêter après l'essai.
- **Lieu :** celui qui est proposé. En décembre 2026, VPS-1 existait seulement au Canada et à Singapour ; prenez le Canada.
- **Image :** « Distribution uniquement », Ubuntu, **version 24.04** (une autre version est choisie au départ).
- **Options payantes :** aucune n'est nécessaire.

Avant de payer, regardez la durée d'engagement et le total dans le panier. OVH envoie ensuite un e-mail avec l'adresse IP du serveur (quatre nombres, par exemple `51.0.0.10`), son nom et un lien vers le mot de passe provisoire.

## 2. Choisir l'adresse du site

- **Sans nom de domaine :** utilisez le nom du serveur donné par OVH, qui ressemble à `vps-1234abcd.vps.ovh.net`. C'est suffisant pour un essai.
- **Avec un nom de domaine :** chez le vendeur du domaine, ajoutez un enregistrement **A** nommé `essai` avec l'adresse IP du serveur. Le site sera sur `essai.votredomaine.tg`. Attendez une heure avant l'étape 3.

## 3. Installer

Ouvrez PowerShell sur votre PC et connectez-vous, en remplaçant l'adresse IP :

```powershell
ssh ubuntu@51.0.0.10
```

Répondez `yes` à la première question, puis entrez le mot de passe provisoire. Rien ne s'affiche pendant la frappe, c'est normal. OVH demande de choisir un nouveau mot de passe et ferme la connexion. Reconnectez-vous avec le nouveau, puis collez ces deux lignes l'une après l'autre :

```bash
curl -fsSL https://raw.githubusercontent.com/joellovi8-bit/rencontre-togo-/main/deploy/installer.sh -o installer.sh
```

```bash
sudo bash installer.sh
```

Le programme demande l'adresse du site, puis travaille seul pendant quelques minutes. À la fin, il affiche l'adresse et le **mot de passe d'accès** à donner aux testeurs.

## 4. Préparer l'essai

1. Ouvrez l'adresse, entrez le mot de passe d'accès et inscrivez-vous avec votre numéro.
2. Pour essayer aussi comme membre, gardez ce compte et créez-en un deuxième, avec un autre numéro, pour l'administration.
3. Sur le serveur, donnez l'administration à ce deuxième compte :

```bash
sudo rencontre admin 90000000
```

4. Ajoutez les 8 profils fictifs, pour que les premiers testeurs ne voient pas un site vide :

```bash
sudo rencontre exemples
```

5. Envoyez l'adresse et le mot de passe d'accès à quelques personnes de confiance, majeures. Demandez-leur de ne rien écrire de sensible.

## Au quotidien

| Commande sur le serveur | Effet |
| --- | --- |
| `sudo rencontre` | Affiche toutes les commandes |
| `sudo rencontre etat` | Dit si le site marche et montre les dernières sauvegardes |
| `sudo rencontre mot-de-passe 90000000` | Donne un mot de passe provisoire à un testeur qui a oublié le sien |
| `sudo rencontre mettre-a-jour` | Installe la dernière version de GitHub, et revient à l'ancienne si elle ne démarre pas |
| `sudo rencontre sauvegarder` | Sauvegarde tout de suite |

## Sauvegardes

Le serveur fait une copie chaque nuit et garde les 14 dernières. Elles sont sur le même serveur : s'il disparaît, elles disparaissent aussi. **Une fois par semaine, gardez une copie sur votre PC.**

Sur le serveur :

```bash
sudo rencontre sauvegarder
```

Puis sur le PC, dans PowerShell :

```powershell
scp ubuntu@51.0.0.10:sauvegarde.tar.gz .
```

Ce fichier contient les numéros et les messages des membres. Ne l'envoyez à personne.

## Avant l'ouverture au public

Ne retirez pas simplement le mot de passe d'accès. Pendant l'essai, les codes SMS s'affichent à l'écran : les numéros « vérifiés » ne prouvent donc rien. Il faut d'abord :

1. brancher un prestataire SMS ;
2. repartir d'une base vide ;
3. avoir la réponse de l'IPDCP, les conditions d'utilisation et la page Vie privée relue.
