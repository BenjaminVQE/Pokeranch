/**
 * Converts cached Showdown GIFs (.cache/showdown) into Phaser atlases:
 *   apps/client/public/assets/pokemon/anim/{id}.png + {id}.json  (and anim/shiny/)
 * Idempotent: existing outputs are skipped. Run `pnpm assets:fetch` first.
 */
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { exists, pool } from './lib/http';

const SRC = '.cache/showdown';
const OUT = 'apps/client/public/assets/pokemon/anim';

async function build(src: string, outBase: string) {
  if (await exists(`${outBase}.json`)) return;
  const buf = await readFile(src);
  const meta = await sharp(buf, { animated: true }).metadata();
  const pages = meta.pages ?? 1;
  const w = meta.width!;
  const h = meta.pageHeight ?? meta.height!;
  const delays = (meta.delay ?? []).map((d) => (d > 0 ? d : 100));
  const strip = await sharp(buf, { animated: true }).png().toBuffer();

  const cols = Math.ceil(Math.sqrt(pages));
  const rows = Math.ceil(pages / cols);
  const composites: sharp.OverlayOptions[] = [];
  const frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }> = {};
  for (let i = 0; i < pages; i++) {
    const x = (i % cols) * w;
    const y = Math.floor(i / cols) * h;
    composites.push({
      input: await sharp(strip)
        .extract({ left: 0, top: i * h, width: w, height: h })
        .toBuffer(),
      left: x,
      top: y,
    });
    frames[String(i)] = { frame: { x, y, w, h } };
  }
  await sharp({
    create: { width: cols * w, height: rows * h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite(composites)
    .png({ compressionLevel: 9 })
    .toFile(`${outBase}.png`);
  await writeFile(
    `${outBase}.json`,
    JSON.stringify({
      frames,
      meta: {
        image: `${outBase.split('/').pop()}.png`,
        size: { w: cols * w, h: rows * h },
        scale: '1',
        delays,
      },
    }),
  );
}

async function main() {
  for (const variant of ['', 'shiny/']) {
    await mkdir(`${OUT}/${variant}`, { recursive: true });
    if (!(await exists(`${SRC}/${variant}`))) continue;
    const files = (await readdir(`${SRC}/${variant}`)).filter((f) => f.endsWith('.gif'));
    console.log(`${variant || 'normal/'}: ${files.length} GIF`);
    await pool(files, 4, async (f) => {
      try {
        await build(`${SRC}/${variant}${f}`, `${OUT}/${variant}${f.replace('.gif', '')}`);
      } catch (e) {
        console.warn(`\n  skip ${f}: ${(e as Error).message}`);
      }
    });
  }
  console.log('Spritesheets OK.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
