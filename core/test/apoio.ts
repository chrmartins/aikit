import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ajustarGarantias } from '../src/loops/controle.js';
import { abrirProjeto, type Projeto } from '../src/projeto.js';

export const AGENTE_FALSO = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'agente-falso.ts');

/** Repositório git temporário com um commit inicial. */
export function repositorio(comGit = true) {
  const raiz = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aikit-teste-')));
  if (comGit) {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: raiz, stdio: 'pipe' }).toString();
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'Teste');
    git('config', 'user.email', 'teste@exemplo.dev');
    fs.writeFileSync(path.join(raiz, 'README.md'), '# teste\n');
    git('add', '.');
    git('commit', '-qm', 'início');
  }
  // os três agentes apontam para o falso; as preferências ficam num arquivo do teste
  process.env.AIKIT_CLAUDE = AGENTE_FALSO;
  process.env.AIKIT_CODEX = AGENTE_FALSO;
  process.env.AIKIT_COPILOT = AGENTE_FALSO;
  process.env.AIKIT_PREFERENCIAS = path.join(raiz, '.preferencias-do-teste.json');
  process.env.AIKIT_FALSO_ATRASO = '5';
  process.env.AIKIT_ESPERA_MS = '10';
  return { raiz, projeto: abrirProjeto(raiz), log: (...a: string[]) => execFileSync('git', a, { cwd: raiz }).toString() };
}

/** Os loops novos param no fim de cada fase; nos testes de outros recursos, isso fica desligado. */
export const semAprovacaoDeFase = (projeto: Projeto, nome: string) => ajustarGarantias(projeto, nome, { aprovarFases: false });
