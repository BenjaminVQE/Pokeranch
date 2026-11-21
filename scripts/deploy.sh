#!/usr/bin/env bash
# Deploys the production stack on the VPS: the images built by the CI are pulled from the private registry, the assets are
# completed, the stack restarts, a health check follows, and a rollback to the previous images if it does not come up.
#   ./scripts/deploy.sh [commit]      (CI passes the commit it just built; without it, the latest commit of main)
# Needs once: `docker login <REGISTRY>` as the user that deploys (the credentials are kept by Docker).
set -euo pipefail
cd "$(dirname "$0")/.."
DC=(docker compose -f docker-compose.prod.yml --env-file .env)

# The Docker network shared with Nginx Proxy Manager (the web container joins it): created once if it does not exist
PROXY_NETWORK=$(grep -E '^PROXY_NETWORK=' .env 2>/dev/null | cut -d= -f2 || true)
PROXY_NETWORK=${PROXY_NETWORK:-nginx-proxy_default}
docker network inspect "$PROXY_NETWORK" >/dev/null 2>&1 || docker network create "$PROXY_NETWORK" >/dev/null

# The compose file and these scripts come from the commit that was built (the images are tagged with it)
git fetch --quiet origin main
TAG=${1:-$(git rev-parse origin/main)}
PREVIOUS=$(cat .deployed-tag 2>/dev/null || true)
git reset --quiet --hard "$TAG"
echo "Deploying ${PREVIOUS:0:7} → ${TAG:0:7}"

up() {
  export IMAGE_TAG="$1"
  "${DC[@]}" --profile tools pull --quiet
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

up "$TAG"
if healthy; then
  echo "$TAG" > .deployed-tag
  docker image prune -f >/dev/null
  echo "Deployed ${TAG:0:7}."
  exit 0
fi

echo "The new version does not answer: logs, then back to ${PREVIOUS:0:7}" >&2
"${DC[@]}" logs --tail=60 server >&2 || true
if [ -n "$PREVIOUS" ]; then
  up "$PREVIOUS"
  healthy || echo "The previous version does not answer either: check the server." >&2
else
  echo "No previous version to go back to (first deploy)." >&2
fi
exit 1
