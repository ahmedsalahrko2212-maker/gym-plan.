// Development: Vite dev server for the UI (hot reload) + Electron pointing at it.
import { spawn } from 'node:child_process';
import { createServer } from 'vite';

await import('./build-main.mjs');
const server = await createServer({ configFile: 'vite.config.ts' });
await server.listen();
const url = server.resolvedUrls.local[0];
const electron = (await import('electron')).default;
const child = spawn(electron, ['.'], { stdio: 'inherit', env: { ...process.env, ELECTRON_RENDERER_URL: url } });
child.on('exit', async (code) => { await server.close(); process.exit(code ?? 0); });
