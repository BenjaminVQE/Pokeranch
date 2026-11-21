#!/usr/bin/env bash
# Load test, step 2: the API on its own port, database and Redis (db 5), with the dev login on
cd "$(dirname "$0")/../.."
export DATABASE_URL="${LOAD_DATABASE_URL:-postgres://pokeranch:pokeranch@localhost:5433/pokeranch_load}"
export REDIS_URL="${LOAD_REDIS_URL:-redis://localhost:6380/5}"
export PORT="${LOAD_PORT:-3200}"
export DEV_LOGIN=true
# Load-test players have no one to place their city: it is put on a free plot for them
export WORLD_GUIDED_START=false
export NODE_ENV=development
exec npx tsx --env-file=../../.env src/index.ts
