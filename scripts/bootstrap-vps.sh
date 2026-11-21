#!/usr/bin/env bash
# First installation on a fresh Debian / Ubuntu VPS: Docker, the code, a .env with generated secrets, the registry login, then the first deploy (the CI must have pushed the images of main).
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
  cp .env.example .env
  rand() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 40; }
  sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|; s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rand)|; s|^SESSION_SECRET=.*|SESSION_SECRET=$(rand)|" .env
  grep -q '^DOMAIN=' .env || echo "DOMAIN=$DOMAIN" >> .env
  echo ".env created. Fill in DISCORD_*, GOOGLE_*, SMTP_* and ADMIN_IDS in $APP_DIR/.env (PROXY_NETWORK: the Docker network of Nginx Proxy Manager)."
fi
# The images come from the private registry: log in once (the credentials stay in ~/.docker/config.json)
REGISTRY=$(grep -E '^REGISTRY=' .env | cut -d= -f2 || true)
docker login "${REGISTRY:-docker.benjamin-vaique.fr}"
./scripts/deploy.sh
DOMAIN=$(grep -E '^DOMAIN=' .env | cut -d= -f2)
NETWORK=$(grep -E '^PROXY_NETWORK=' .env | cut -d= -f2 || true)
cat <<MSG

Next, in Nginx Proxy Manager:
  Proxy Hosts > Add Proxy Host: domain ${DOMAIN}, scheme http, Forward Hostname pokeranch-web, port 80,
  Websockets Support ON; SSL tab: Request a new Let's Encrypt certificate + Force SSL.
  NPM must be on the Docker network "${NETWORK:-nginx-proxy_default}":  docker network connect ${NETWORK:-nginx-proxy_default} <npm container>
MSG
