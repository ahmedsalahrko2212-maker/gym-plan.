import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The renderer (UI) is a normal React + TypeScript app, loaded by Electron from app://local/ (or the dev server).
export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  build: { outDir: '../../dist/renderer', emptyOutDir: true, target: 'chrome130', sourcemap: false },
  server: { port: 5183, strictPort: true },
});
