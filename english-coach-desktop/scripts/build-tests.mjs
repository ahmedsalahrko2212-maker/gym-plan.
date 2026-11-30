// Unit tests are TypeScript: bundle each one with esbuild, then run them with node --test.
import { build } from 'esbuild';
import fs from 'node:fs';

const entries = fs.readdirSync('tests/unit').filter((f) => f.endsWith('.test.ts')).map((f) => `tests/unit/${f}`);
fs.rmSync('dist-test', { recursive: true, force: true });
await build({ entryPoints: entries, outdir: 'dist-test', bundle: true, platform: 'node', target: 'node22', format: 'cjs', outExtension: { '.js': '.cjs' }, external: ['electron'], logLevel: 'warning' });
