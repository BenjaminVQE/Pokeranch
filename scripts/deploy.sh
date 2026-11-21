#!/usr/bin/env bash
# Deploys the production stack on the VPS: new code, assets, restart, health check, and a rollback if it does not come up.
# Run from the app directory (CI does it over SSH after every push on main); safe to run by hand too.
set -euo pipefail
cd "$(dirname "$0")/.."
DC=(docker compose -f docker-compose.prod.yml --env-file .env)

# The Docker network shared with Nginx Proxy Manager (the web container joins it): created once if it does not exist
PROXY_NETWORK=$(grep -E '^PROXY_NETWORK=' .env 2>/dev/null | cut -d= -f2 || true)
PROXY_NETWORK=${PROXY_NETWORK:-nginx-proxy_default}
docker network inspect "$PROXY_NETWORK" >/dev/null 2>&1 || docker network create "$PROXY_NETWORK" >/dev/null

PREVIOUS=$(git rev-parse HEAD)
git fetch --quiet origin main
git merge --ff-only origin/main
CURRENT=$(git rev-parse HEAD)
echo "Deploying ${PREVIOUS:0:7} → ${CURRENT:0:7}"

up() {
  "${DC[@]}" build
  # Sprites, artwork, cries, items... (only what is missing is downloaded: long the first time, a few seconds after)
  "${DC[@]}" --profile tools run --rm assets
  "${DC[@]}" up -d --remove-orphans
}

healthy() {
  for _ in $(seq 1 30); do
    if "${DC[@]}" exec -T server wget -qO- http://localhost:3100/api/health 2>/dev/null | grep -q '"ok":true'; then return 0; fi
    sleep 2
  done
  return 1
}

up
if healthy; then
  docker image prune -f >/dev/null
  echo "Deployed ${CURRENT:0:7}."
  exit 0
fi

echo "The new version does not answer: logs, then back to ${PREVIOUS:0:7}" >&2
"${DC[@]}" logs --tail=60 server >&2 || true
git reset --hard "$PREVIOUS"
up
healthy || echo "The previous version does not answer either: check the server." >&2
exit 1
