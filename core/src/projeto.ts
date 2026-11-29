import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { lerJson } from './util/arquivos.js';
import { ehRepositorio, raizDoRepositorio, repositoriosInternos, temCommits } from './util/git.js';

export interface Projeto {
  /** Raiz do repositório git (ou a pasta atual, sem git). */
  raiz: string;
  /** <raiz>/.aikit */
  aikit: string;
  /** Há ao menos um repositório git (a raiz ou, numa pasta com vários, os de dentro). */
  git: boolean;
  /**
   * Os repositórios em que os loops trabalham, relativos à raiz: `['.']` num projeto
   * comum; numa pasta com vários repositórios (backend e frontend lado a lado), as
   * subpastas que têm git próprio; vazio sem git.
   */
  repositorios: string[];
}

/** A pasta junta vários repositórios (cada um com branch e commits próprios). */
export const variosRepositorios = (p: Projeto) => p.repositorios.some((r) => r !== '.');

/**
 * Pasta do aikit (onde ficam core/, cli/ e desktop/). O desktop empacota o core
 * num bundle e informa a pasta por AIKIT_HOME.
 */
export const PASTA_AIKIT = process.env.AIKIT_HOME ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Pasta do CLI: o vigia e os comandos sem tela rodam por ele. */
export const PASTA_CLI = path.join(PASTA_AIKIT, 'cli');

/** Entrada do CLI (TypeScript, rodado direto pelo Node 22.18+). */
export const ENTRADA_CLI = path.join(PASTA_CLI, 'bin', 'aikit.ts');

/** Executável do Node para os processos filhos. Dentro do Electron, o `node` do PATH. */
export const NODE = process.env.AIKIT_NODE ?? (process.versions.electron ? 'node' : process.execPath);

/** Argumentos do Node para rodar arquivos .ts sem o aviso de recurso experimental. */
export const ARGS_NODE = ['--disable-warning=ExperimentalWarning'];

export const VERSAO = lerJson<{ version: string }>(path.join(PASTA_AIKIT, 'package.json'))?.version ?? '0.0.0';

/** Sem git: a pasta mais próxima (ela mesma ou acima) que já tem .aikit/. */
function pastaComAikit(inicio: string): string | undefined {
  for (let atual = inicio; ; atual = path.dirname(atual)) {
    if (fs.existsSync(path.join(atual, '.aikit'))) return atual;
    if (path.dirname(atual) === atual) return undefined;
  }
}

/**
 * A raiz é o topo do repositório git; sem git, a pasta acima que tem .aikit/; senão,
 * a própria pasta. Uma raiz sem git (ou com um git ainda sem commits) que tem
 * repositórios nas subpastas vira uma pasta com vários repositórios.
 */
export function abrirProjeto(pasta = process.env.AIKIT_RAIZ ?? process.cwd()): Projeto {
  const absoluta = path.resolve(pasta);
  const topo = raizDoRepositorio(absoluta);
  if (topo && temCommits(topo)) return { raiz: topo, aikit: path.join(topo, '.aikit'), git: true, repositorios: ['.'] };
  const raiz = topo ?? pastaComAikit(absoluta) ?? absoluta;
  const internos = repositoriosInternos(raiz);
  if (internos.length) return { raiz, aikit: path.join(raiz, '.aikit'), git: true, repositorios: internos };
  const git = ehRepositorio(raiz);
  return { raiz, aikit: path.join(raiz, '.aikit'), git, repositorios: git ? ['.'] : [] };
}

/** Cria .aikit/ com o .gitignore da parte que não é versionada. */
export function garantirAikit(projeto: Projeto) {
  fs.mkdirSync(path.join(projeto.aikit, 'loops'), { recursive: true });
  // o que é só da máquina fica fora do git; um .gitignore antigo ganha as linhas que faltam
  const ignore = path.join(projeto.aikit, '.gitignore');
  const atual = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  const faltam = ['loops/*/.execucao/', 'testes/', 'memoria/sessoes/'].filter((l) => !atual.split('\n').includes(l));
  if (faltam.length) fs.writeFileSync(ignore, `${atual}${atual && !atual.endsWith('\n') ? '\n' : ''}${faltam.join('\n')}\n`);
}
