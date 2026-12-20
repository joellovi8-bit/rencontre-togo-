#!/usr/bin/env bash
# Installe Rencontre Togo en essai privé sur un serveur Ubuntu neuf.
# Peut être relancé : les données et le mot de passe d'accès sont conservés.
set -Eeuo pipefail

REPO=${REPO:-https://github.com/joellovi8-bit/rencontre-togo-.git}
BRANCH=${BRANCH:-main}
APP=/opt/rencontre-togo
ENV_FILE=/etc/rencontre-togo.env
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
# Attend la fin des mises à jour automatiques d'un serveur neuf, et garde les réglages déjà en place.
APT=(apt-get -q -o DPkg::Lock::Timeout=300 -o Dpkg::Options::=--force-confold -o Dpkg::Options::=--force-confdef)

step() { printf '\n== %s\n' "$1"; }
stop() { printf '\nArrêt : %s\n' "$1" >&2; exit 1; }
trap 'printf "\nL’installation s’est arrêtée (ligne %s). Copiez les derniers messages et envoyez-les à Claude.\n" "$LINENO" >&2' ERR

main() {
  [ "$(id -u)" = 0 ] || stop "lancez la commande avec sudo."
  . /etc/os-release
  [ "${ID:-}" = ubuntu ] || stop "ce script est prévu pour Ubuntu, pas pour ${PRETTY_NAME:-ce système}."

  DOMAIN=${DOMAIN:-}
  if [ -z "$DOMAIN" ]; then
    read -rp "Adresse du site (ex. essai.monsite.tg, ou le nom du serveur donné par OVH) : " DOMAIN </dev/tty
  fi
  DOMAIN=$(printf '%s' "$DOMAIN" | tr 'A-Z' 'a-z' | sed -E 's#^https?://##; s#/.*$##')
  if [ "$DOMAIN" != localhost ]; then
    [[ "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || stop "« $DOMAIN » n’est pas une adresse valide."
    local found match=0 ip
    found=$(getent ahostsv4 "$DOMAIN" | awk '{print $1}' | sort -u || true)
    for ip in $found; do if hostname -I | tr ' ' '\n' | grep -qxF "$ip"; then match=1; fi; done
    [ "$match" = 1 ] || stop "$DOMAIN ne mène pas à ce serveur (trouvé : ${found:-rien} ; serveur : $(hostname -I)). Corrigez le nom de domaine, attendez, puis relancez."
  fi

  step "1/6 Mise à jour du système"
  "${APT[@]}" update
  [ -n "${SANS_MISE_A_JOUR:-}" ] || "${APT[@]}" upgrade -y
  "${APT[@]}" install -y ca-certificates curl git gnupg ufw unattended-upgrades

  step "2/6 Node.js et Caddy"
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/nodesource.gpg
  echo "deb [signed-by=/usr/share/keyrings/nodesource.gpg] https://deb.nodesource.com/node_24.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt > /etc/apt/sources.list.d/caddy-stable.list
  chmod 644 /usr/share/keyrings/nodesource.gpg /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/*.list
  "${APT[@]}" update
  "${APT[@]}" install -y nodejs caddy

  step "3/6 Code du site"
  id rencontre >/dev/null 2>&1 || useradd --system --home-dir /var/lib/rencontre-togo --shell /usr/sbin/nologin rencontre
  if [ -d "$APP/.git" ]; then
    git -C "$APP" fetch --quiet origin
    git -C "$APP" merge --quiet --ff-only '@{upstream}'
  else
    git clone --quiet --branch "$BRANCH" "$REPO" "$APP"
  fi
  install -d -o rencontre -g rencontre -m 700 /var/lib/rencontre-togo /var/backups/rencontre-togo
  ln -sfn "$APP/deploy/rencontre" /usr/local/bin/rencontre
  chmod 755 "$APP/deploy/rencontre"
  git -C "$APP" config core.fileMode false

  step "4/6 Réglages"
  if [ ! -f "$ENV_FILE" ]; then
    local password
    password=$(node -e "const {randomInt}=require('crypto'),a='abcdefghjkmnpqrstuvwxyz23456789';console.log([0,1,2,3].map(()=>Array.from({length:4},()=>a[randomInt(a.length)]).join('')).join('-'))")
    ( umask 077; cat > "$ENV_FILE" <<REGLAGES
NODE_ENV=production
PORT=3000
DATA_DIR=/var/lib/rencontre-togo
BACKUP_DIR=/var/backups/rencontre-togo
TRUST_PROXY=1
SITE_PASSWORD=$password
PUSH_CONTACT=https://$DOMAIN
REGLAGES
    )
  fi
  cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	encode zstd gzip
	request_body {
		max_size 4MB
	}
	reverse_proxy 127.0.0.1:3000
}
CADDY

  step "5/6 Démarrage et sauvegarde quotidienne"
  rencontre installer-code
  systemctl enable --quiet rencontre-togo
  systemctl restart rencontre-togo
  rencontre attendre || { journalctl -u rencontre-togo -n 30 --no-pager; stop "le site ne démarre pas."; }
  systemctl enable --quiet --now rencontre-togo-sauvegarde.timer
  systemctl start rencontre-togo-sauvegarde.service
  systemctl enable --quiet caddy
  systemctl restart caddy

  step "6/6 Pare-feu"
  # On autorise d'abord la connexion à distance, pour ne pas se fermer la porte.
  local port
  for port in $(sshd -T 2>/dev/null | awk '$1 == "port" {print $2}' || true) 22; do ufw allow "$port/tcp" >/dev/null; done
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw --force enable >/dev/null

  printf '\nInstallation terminée.\n  Adresse : https://%s\n  Mot de passe d’accès : %s\n' "$DOMAIN" "$(rencontre acces)"
  printf 'La première ouverture peut prendre une minute, le temps de créer le certificat de sécurité.\nAide : sudo rencontre\n'
}
main "$@"
