#!/usr/bin/env bash
# First installation on the VPS. No source code is needed there: the CI copies docker-compose.prod.yml, .env.example and the
# scripts into the app folder (VPS_APP_DIR) on its first run, and the images come from the private registry. This script
# then makes the .env (secrets generated), logs in to the registry and does the first deploy.
#   cd <VPS_APP_DIR> && ./scripts/bootstrap-vps.sh
set -euo pipefail
cd "$(dirname "$0")/.."
command -v docker >/dev/null || curl -fsSL https://get.docker.com | sh

if [ ! -f .env ]; then
  [ -f .env.example ] || { echo ".env.example is missing: let the CI run once (it copies the files here)." >&2; exit 1; }
  read -rp "Domain name (e.g. pokeranch.example.com): " DOMAIN
  cp .env.example .env
  rand() { head -c 48 /dev/urandom | base64 | tr -d '/+=\n' | head -c 40; }
  sed -i "s|^DOMAIN=.*|DOMAIN=$DOMAIN|; s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(rand)|; s|^SESSION_SECRET=.*|SESSION_SECRET=$(rand)|" .env
  echo ".env created. Fill in DISCORD_*, GOOGLE_*, SMTP_* and ADMIN_IDS in $(pwd)/.env (PROXY_NETWORK: the Docker network of Nginx Proxy Manager)."
  read -rp "Press Enter when it is done " _
fi

# The images come from the private registry: log in once (the credentials stay in ~/.docker/config.json)
REGISTRY=$(grep -E '^REGISTRY=' .env | cut -d= -f2 || true)
docker login "${REGISTRY:-docker.benjamin-vaique.fr}"
./scripts/deploy.sh latest

DOMAIN=$(grep -E '^DOMAIN=' .env | cut -d= -f2)
NETWORK=$(grep -E '^PROXY_NETWORK=' .env | cut -d= -f2 || true)
cat <<MSG

Next, in Nginx Proxy Manager:
  Proxy Hosts > Add Proxy Host: domain ${DOMAIN}, scheme http, Forward Hostname pokeranch-web, port 80,
  Websockets Support ON; SSL tab: Request a new Let's Encrypt certificate + Force SSL.
  NPM must be on the Docker network "${NETWORK:-nginx-proxy_default}".
MSG
