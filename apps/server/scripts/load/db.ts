/**
 * Load test, step 1: an empty database of its own (`pokeranch_load`, next to the dev one) with every migration applied,
 * so a load test never touches real or dev data. Run again to wipe it and start over.
 */
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';

const base = process.env.LOAD_ADMIN_URL ?? 'postgres://pokeranch:pokeranch@localhost:5433/postgres';
const url = process.env.LOAD_DATABASE_URL ?? 'postgres://pokeranch:pokeranch@localhost:5433/pokeranch_load';
const name = new URL(url).pathname.slice(1);
if (!/^[a-z0-9_]+$/.test(name) || name === 'pokeranch')
  throw new Error(`Refusing to wipe database "${name}"`);

const admin = postgres(base, { max: 1 });
await admin.unsafe(`drop database if exists ${name} with (force)`);
await admin.unsafe(`create database ${name}`);
await admin.end();
const r = spawnSync('npx', ['tsx', '--env-file=../../.env', 'src/db/migrate.ts'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`Database ${name} ready.`);
