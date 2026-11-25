import { buildApp } from './app';
import { evolveAllDue } from './lib/evolve';
import { env } from './env';
import { startJobs } from './jobs';
import { settleWorlds } from './modules/world/service';
import { attachSocket } from './modules/chat/socket';
import { flushUsage, pruneUsage } from './lib/usage';
import { getAwakeningTuning } from './lib/settings';

// Pokémon above an evolution level before the rule existed evolve now
const evolved = await evolveAllDue();
if (evolved) console.log(`${evolved} Pokémon évolués (rattrapage)`);
await settleWorlds();
// The awakening values the admins can change (bonus per rank, stars) feed the stats everywhere: load them now, and keep
// them fresh (the cache lasts a few seconds, other server processes may have changed the setting)
await getAwakeningTuning();
setInterval(() => void getAwakeningTuning().catch(() => undefined), 15_000).unref();
const app = await buildApp();
attachSocket(app);
await startJobs((m) => app.log.warn(m));
await pruneUsage().catch(() => undefined);
process.on('SIGTERM', () => void flushUsage());
await app.listen({ port: env.PORT, host: '0.0.0.0' });
console.log(`PokéRanch API on :${env.PORT}`);
