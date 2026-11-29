#!/usr/bin/env -S node --disable-warning=ExperimentalWarning
/**
 * Entrada do CLI. O Node 22.18+ roda este arquivo .ts direto; o resto (JSX do
 * Ink e os imports do core) passa pelo tsx, registrado aqui.
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const cli = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tsconfig = path.join(cli, 'tsconfig.json');
process.env.TSX_TSCONFIG_PATH = tsconfig;
const { register } = await import('tsx/esm/api');
register({ tsconfig });
await import(pathToFileURL(path.join(cli, 'src', 'main.tsx')).href);
