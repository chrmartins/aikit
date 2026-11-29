/**
 * Compila o desktop:
 *   - processo principal (src/main.ts + o core) → dist/main.js (ESM, um bundle só)
 *   - ponte (src/preload.ts) → dist/preload.cjs (CommonJS, exigido pela janela isolada)
 *   - telas (renderer/) → dist/renderer/ (Vite + React)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { build as esbuild } from 'esbuild';
import { build as vite } from 'vite';

const desktop = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(desktop, 'dist');
fs.rmSync(dist, { recursive: true, force: true });

await esbuild({
  entryPoints: [path.join(desktop, 'src', 'main.ts')],
  outfile: path.join(dist, 'main.js'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node20',
  external: ['electron'],
  sourcemap: true,
  // o bundle ESM ainda pode precisar de require() para módulos internos do Node
  banner: { js: "import { createRequire as __criarRequire } from 'node:module'; const require = __criarRequire(import.meta.url);" },
  logLevel: 'warning',
});

await esbuild({
  entryPoints: [path.join(desktop, 'src', 'preload.ts')],
  outfile: path.join(dist, 'preload.cjs'),
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  external: ['electron'],
  logLevel: 'warning',
});

await vite({
  configFile: false,
  root: path.join(desktop, 'renderer'),
  base: './',
  plugins: [react()],
  logLevel: 'warn',
  build: { outDir: path.join(dist, 'renderer'), emptyOutDir: true, sourcemap: true },
});

process.stdout.write(`desktop compilado em ${path.relative(process.cwd(), dist) || dist}\n`);
