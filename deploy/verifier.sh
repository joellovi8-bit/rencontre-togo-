#!/usr/bin/env bash
# Vérifie une installation faite avec DOMAIN=localhost (utilisé par GitHub, pas sur le vrai serveur).
set -euxo pipefail
jar=$(mktemp)
web() { curl -sk --retry 10 --retry-all-errors --retry-delay 2 -b "$jar" -c "$jar" -H 'Origin: https://localhost' "$@"; }
refuse() { if "$@"; then echo "aurait dû échouer : $*"; exit 1; fi; }
code() { web -o /dev/null -w '%{http_code}' "$@"; }

[ "$(code https://localhost/)" = 401 ]
[ "$(code https://localhost/inscription)" = 401 ]
[ "$(code -d password=mauvais https://localhost/acces)" = 401 ]
[ "$(code --data-urlencode "password=$(sudo rencontre acces)" https://localhost/acces)" = 303 ]
[ "$(code https://localhost/)" = 200 ]
curl -s -o /dev/null -w '%{redirect_url}' http://localhost/ | grep '^https://localhost/'

sudo rencontre exemples
[ "$(code -d 'name=Essai&city=Lomé&intent=serieux&gender=homme&seeking=femme&birthdate=1995-05-05&phone=91000001&password=motdepasse1&accept=1' https://localhost/inscription)" = 303 ]
web https://localhost/decouvrir | grep -F 'J’aime cette réponse'
sudo rencontre mot-de-passe 91000001

# Sauvegarde, perte d'un compte, restauration.
sudo rencontre sauvegarder
test -s "$HOME/sauvegarde.tar.gz"
[ "$(code -d 'name=Perdu&city=Lomé&intent=serieux&gender=homme&seeking=femme&birthdate=1995-05-05&phone=91000002&password=motdepasse1&accept=1' https://localhost/inscription)" = 303 ]
sudo rencontre restaurer "$HOME/sauvegarde.tar.gz" | grep -F '9 comptes'
refuse sudo rencontre restaurer /etc/hostname
[ "$(code https://localhost/)" = 200 ]
sudo rencontre admin 91000001

# Mise à jour normale, puis version cassée : le site doit revenir en arrière.
git config user.name essai; git config user.email essai@localhost
git commit -q --allow-empty -m 'nouvelle version'
sudo rencontre mettre-a-jour | grep -F 'nouvelle version'
echo 'throw new Error("cassé")' > server.js; git commit -qam 'version cassée'
refuse sudo rencontre mettre-a-jour
curl -fsS http://127.0.0.1:3000/sante

# Relancer l'installation garde le mot de passe. Le port du site n'est pas public.
systemctl is-enabled rencontre-togo rencontre-togo-sauvegarde.timer caddy
before=$(sudo rencontre acces)
git reset -q --hard HEAD~1
sudo git -C /opt/rencontre-togo fetch -q origin +essai:refs/remotes/origin/essai
sudo SANS_MISE_A_JOUR=1 DOMAIN=localhost bash /opt/rencontre-togo/deploy/installer.sh
[ "$(sudo rencontre acces)" = "$before" ]
refuse curl -s -m 3 "http://$(hostname -I | cut -d' ' -f1):3000/sante"
sudo stat -c '%a %U' /etc/rencontre-togo.env /var/lib/rencontre-togo /var/backups/rencontre-togo
sudo rencontre etat
