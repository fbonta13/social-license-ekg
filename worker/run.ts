// Usage: tsx worker/run.ts <collect|classify|alerts|brief|daily|seed-demo>
import { alerts, brief, classify, collect, seedDemo } from './pipeline';

const steps: Record<string, () => Promise<void>> = {
  collect, classify: () => classify(), alerts, brief, 'seed-demo': seedDemo,
  daily: async () => { await collect(); await classify(); await alerts(); },
};

const cmd = process.argv[2] ?? 'daily';
const fn = steps[cmd];
if (!fn) { console.error(`Unknown command ${cmd}. Use one of: ${Object.keys(steps).join(', ')}`); process.exit(1); }
const t = Date.now();
fn().then(() => console.log(`${cmd} done in ${Math.round((Date.now() - t) / 1000)} s`)).catch((e) => { console.error(e); process.exit(1); });
