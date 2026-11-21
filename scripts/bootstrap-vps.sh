#!/usr/bin/env bash
# First installation on a fresh Debian / Ubuntu VPS: Docker, the code, a .env with generated secrets, then the first deploy.
#   curl -fsSL https://raw.githubusercontent.com/BenjaminVQE/Pokeranch/main/scripts/bootstrap-vps.sh | bash   (public repo)
# or, for a private repo, clone it first (deploy key or token) and run  ./scripts/bootstrap-vps.sh  from inside it.
set -euo pipefail
APP_DIR="${APP_DIR:-/opt/pokeranch}"
REPO="${REPO:-https://github.com/BenjaminVQE/Pokeranch.git}"

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sh
fi
if [ ! -d "$APP_DIR/.git" ]; then
  git clone "$REPO" "$APP_DIR"
fi
cd "$APP_DIR"

if [ ! -f .env ]; then
  read -rp "Domain name (e.g. pokeranch.example.com): " DOMAIN
  read -rp "E-mail for the HTTPS certificate: " ACME_EMAIL
  cp .env.example .env
  rand() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 40; }
  sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|; s|^ACME_EMAIL=.*|ACME_EMAIL=$ACME_EMAIL|; s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rand)|; s|^SESSION_SECRET=.*|SESSION_SECRET=$(rand)|" .env
  grep -q '^DOMAIN=' .env || echo "DOMAIN=$DOMAIN" >> .env
  grep -q '^ACME_EMAIL=' .env || echo "ACME_EMAIL=$ACME_EMAIL" >> .env
  echo ".env created. Fill in DISCORD_*, GOOGLE_*, SMTP_* and ADMIN_IDS in $APP_DIR/.env, then run ./scripts/deploy.sh again."
fi
./scripts/deploy.sh
