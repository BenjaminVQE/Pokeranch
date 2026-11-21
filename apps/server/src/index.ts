import { buildApp } from './app';
import { evolveAllDue } from './lib/evolve';
import { env } from './env';
import { startJobs } from './jobs';
import { settleWorlds } from './modules/world/service';
import { attachSocket } from './modules/chat/socket';

// Pokémon above an evolution level before the rule existed evolve now
const evolved = await evolveAllDue();
if (evolved) console.log(`${evolved} Pokémon évolués (rattrapage)`);
await settleWorlds();
const app = await buildApp();
attachSocket(app);
await startJobs((m) => app.log.warn(m));
await app.listen({ port: env.PORT, host: '0.0.0.0' });
console.log(`PokéRanch API on :${env.PORT}`);
