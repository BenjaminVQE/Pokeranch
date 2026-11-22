/**
 * Downloads official Pokémon assets once and self-hosts them in apps/client/public/assets.
 * Idempotent: existing files are skipped.
 * Usage: pnpm assets:fetch [--max=1025] [--only=1,4,7] [--no-anim] [--no-cries]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { BALLS } from '../packages/shared/src/config/balance';
import { GYMS } from '../packages/shared/src/pve/gyms';
import { FOSSILS, MINERALS } from '../packages/shared/src/game/mining';
import { FORMS, FORM_ITEMS, REGIONAL_FORMS } from '../packages/shared/src/data';
import { TYPE_SLUGS } from '../packages/shared/src/types/pokemon';
import { exists, fetchWithRetry, pool, sleep } from './lib/http';

const SPRITES = 'https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites';
/** Battle backgrounds from Pokémon Showdown: fx/ = CC0 pixel art, sprites/gen6bgs/ = official game backgrounds */
const SHOWDOWN = 'https://play.pokemonshowdown.com';
const BACKGROUNDS_PIXEL = [
  'route',
  'forest',
  'meadow',
  'earthycave',
  'dampcave',
  'deepsea',
  'thunderplains',
  'icecave',
  'mountain',
  'beach',
  'beachshore',
  'desert',
  'city',
  'volcanocave',
  'river',
];
const BACKGROUNDS_HD = ['elite4drake', 'skypillar', 'leaderwallace', 'library'];
const CRIES = 'https://raw.githubusercontent.com/PokeAPI/cries/main/cries/pokemon/latest';
const OUT = 'apps/client/public/assets';
const CACHE = '.cache';

const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string) => process.argv.includes(`--${name}`);
const MAX = Number(arg('max') ?? 1025);
const ONLY = arg('only')?.split(',').map(Number);
const ids = ONLY ?? Array.from({ length: MAX }, (_, i) => i + 1);
/** What to fetch: the species, and the alternate forms (their pictures come from `assetKey` in PokéAPI but are stored under the form's own id) */
const entries: { id: number; key: string; cry: string }[] = [
  ...ids.map((id) => ({ id, key: String(id), cry: String(id) })),
  // (a form that has no cry of its own, like the Arceus forms, uses the one of its species)
  ...(ONLY
    ? []
    : [...FORMS, ...REGIONAL_FORMS].map((f) => {
        const key = f.assetKey ?? String(f.id);
        return { id: f.id, key, cry: key.includes('-') ? String(f.formOf ?? f.regionalOf) : key };
      })),
];

const ITEMS = [
  ...Object.values(BALLS).map((b) => b.itemSlug),
  // The Mine: fossils and minerals (read from the game data, so a new one is fetched without touching this list)
  // Form items (Plates, Orbs, Mega Stones): they drop from Raids
  ...FORM_ITEMS.map((i) => i.slug),
  ...FOSSILS.map((f) => f.item),
  ...MINERALS.map((m) => m.item),
  'oran-berry',
  'sitrus-berry',
  'razz-berry',
  'pecha-berry',
  'leppa-berry',
  'rare-candy',
  'nugget',
  'big-nugget',
  'star-piece',
  'exp-share',
  'shiny-stone',
  'shiny-charm',
  'fire-stone',
  'water-stone',
  'thunder-stone',
  'leaf-stone',
  'moon-stone',
  'everstone',
  'amulet-coin',
];

const missing: string[] = [];
const CIRCLE_MASK = Buffer.from(
  '<svg width="40" height="40"><circle cx="20" cy="20" r="20" fill="#fff"/></svg>',
);

async function download(url: string): Promise<Buffer | null> {
  const res = await fetchWithRetry(url);
  if (!res) return null;
  return Buffer.from(await res.arrayBuffer());
}

/** Download → optional transform → write. Skips if the target already exists. */
async function fetchTo(url: string, target: string, transform?: (b: Buffer) => Promise<Buffer>) {
  if (await exists(target)) return;
  const buf = await download(url);
  if (!buf) {
    missing.push(url);
    return;
  }
  await writeFile(target, transform ? await transform(buf) : buf);
  await sleep(10);
}

const toWebp = (size: number) => (b: Buffer) =>
  sharp(b)
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 88 })
    .toBuffer();

async function main() {
  for (const d of ['pokemon/shiny', 'artwork/shiny', 'cries', 'items', 'types'])
    await mkdir(`${OUT}/${d}`, { recursive: true });
  await mkdir(`${CACHE}/showdown/shiny`, { recursive: true });

  console.log('Items (Balls, Baies…)');
  for (const slug of ITEMS) await fetchTo(`${SPRITES}/items/${slug}.png`, `${OUT}/items/${slug}.png`);

  console.log('Type icons');
  for (const [i, slug] of TYPE_SLUGS.entries()) {
    // Official labels contain the English type name: keep only the round icon (left 40px),
    // the French name is rendered by the UI.
    await fetchTo(
      `${SPRITES}/types/generation-ix/scarlet-violet/${i + 1}.png`,
      `${OUT}/types/${slug}.png`,
      (b) =>
        sharp(b)
          .extract({ left: 0, top: 0, width: 40, height: 40 })
          .composite([{ input: CIRCLE_MASK, blend: 'dest-in' }])
          .png()
          .toBuffer(),
    );
  }

  console.log('Gym badges');
  await mkdir(`${OUT}/badges`, { recursive: true });
  const badgeIds = [...new Set(GYMS.map((g) => g.badgeSprite).filter((b): b is number => b !== null))];
  for (const id of badgeIds)
    await fetchTo(`${SPRITES}/badges/${id}.png`, `${OUT}/badges/${id}.webp`, (b) =>
      sharp(b)
        .resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 92 })
        .toBuffer(),
    );

  console.log('Battle backgrounds');
  await mkdir(`${OUT}/backgrounds`, { recursive: true });
  for (const b of BACKGROUNDS_PIXEL)
    await fetchTo(`${SHOWDOWN}/fx/bg-${b}.png`, `${OUT}/backgrounds/${b}.webp`, (buf) =>
      sharp(buf).webp({ lossless: true }).toBuffer(),
    );
  for (const b of BACKGROUNDS_HD)
    await fetchTo(`${SHOWDOWN}/sprites/gen6bgs/bg-${b}.jpg`, `${OUT}/backgrounds/hd-${b}.webp`, (buf) =>
      sharp(buf).webp({ quality: 85 }).toBuffer(),
    );

  console.log(
    `Pokémon sprites, artworks, cries (${ids.length} species + ${entries.length - ids.length} forms)`,
  );
  await pool(entries, 8, async ({ id, key, cry }) => {
    await fetchTo(`${SPRITES}/pokemon/other/home/${key}.png`, `${OUT}/pokemon/${id}.webp`, toWebp(256));
    await fetchTo(
      `${SPRITES}/pokemon/other/home/shiny/${key}.png`,
      `${OUT}/pokemon/shiny/${id}.webp`,
      toWebp(256),
    );
    await fetchTo(
      `${SPRITES}/pokemon/other/official-artwork/${key}.png`,
      `${OUT}/artwork/${id}.webp`,
      toWebp(475),
    );
    await fetchTo(
      `${SPRITES}/pokemon/other/official-artwork/shiny/${key}.png`,
      `${OUT}/artwork/shiny/${id}.webp`,
      toWebp(475),
    );
    if (!flag('no-cries')) await fetchTo(`${CRIES}/${cry}.ogg`, `${OUT}/cries/${id}.ogg`);
    if (!flag('no-anim')) {
      // Raw GIFs are cached; build-spritesheets turns them into Phaser atlases.
      await fetchTo(`${SPRITES}/pokemon/other/showdown/${key}.gif`, `${CACHE}/showdown/${id}.gif`);
      await fetchTo(
        `${SPRITES}/pokemon/other/showdown/shiny/${key}.gif`,
        `${CACHE}/showdown/shiny/${id}.gif`,
      );
    }
  });

  if (missing.length) {
    console.warn(`\n⚠ ${missing.length} asset(s) missing upstream (404):`);
    for (const m of missing) console.warn('  ' + m);
    await writeFile(`${OUT}/missing.json`, JSON.stringify(missing, null, 1));
  }
  console.log('Assets OK.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
