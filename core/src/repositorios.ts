/**
 * Git em projetos com um ou vários repositórios. Num projeto comum há um só
 * (`.`); numa pasta com vários (backend e frontend lado a lado), cada subpasta
 * com git próprio. Os caminhos que entram e saem daqui são sempre relativos à
 * raiz do projeto (por exemplo `api/src/x.ts`); a tradução para cada
 * repositório fica escondida aqui.
 */
import path from 'node:path';
import { type Projeto, variosRepositorios } from './projeto.js';
import { branchAtual, curto, head, irParaBranch } from './util/git.js';

export interface Repositorio {
  /** Relativa à raiz do projeto (`.` num projeto comum). */
  pasta: string;
  /** Caminho absoluto. */
  raiz: string;
}

export const repositoriosDo = (p: Projeto): Repositorio[] => p.repositorios.map((pasta) => ({ pasta, raiz: path.join(p.raiz, pasta) }));

const normalizar = (c: string) => c.replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/+$/, '') || '.';

/**
 * Os caminhos do projeto que caem neste repositório, relativos a ele. `todos`:
 * o repositório inteiro entra (escopo vazio, `.`, ou uma pasta que o contém).
 * `fora`: nenhum caminho cai nele.
 */
export function caminhosNoRepositorio(pasta: string, caminhos: string[]): { fora: boolean; todos: boolean; caminhos: string[] } {
  if (pasta === '.') return { fora: false, todos: !caminhos.length, caminhos };
  if (!caminhos.length) return { fora: false, todos: true, caminhos: [] };
  const dentro: string[] = [];
  for (const bruto of caminhos) {
    const c = normalizar(bruto);
    if (c === '.' || c === pasta || pasta.startsWith(`${c}/`)) return { fora: false, todos: true, caminhos: [] };
    if (c.startsWith(`${pasta}/`)) dentro.push(c.slice(pasta.length + 1));
  }
  return { fora: !dentro.length, todos: false, caminhos: dentro };
}

/** Só as exclusões que caem dentro do repositório (as de fora o git recusaria). */
export function exclusoesNoRepositorio(pasta: string, excluir: string[]): string[] {
  if (pasta === '.') return excluir;
  return excluir.map(normalizar).flatMap((c) => (c.startsWith(`${pasta}/`) ? [c.slice(pasta.length + 1)] : []));
}

/** Prefixa com a pasta do repositório um caminho relativo a ele. */
export const noProjeto = (pasta: string, arquivo: string) => (pasta === '.' ? arquivo : `${pasta}/${arquivo}`);

/**
 * Roda `fn` em cada repositório que o escopo alcança, com os caminhos e as
 * exclusões já traduzidos (lista vazia = o repositório inteiro).
 */
export function emCadaRepositorio<T>(
  p: Projeto,
  caminhos: string[],
  excluir: string[],
  fn: (repo: Repositorio, caminhos: string[], excluir: string[]) => T,
): { repo: Repositorio; valor: T }[] {
  const saida: { repo: Repositorio; valor: T }[] = [];
  for (const repo of repositoriosDo(p)) {
    const alvo = caminhosNoRepositorio(repo.pasta, caminhos);
    if (alvo.fora) continue;
    saida.push({ repo, valor: fn(repo, alvo.caminhos, exclusoesNoRepositorio(repo.pasta, excluir)) });
  }
  return saida;
}

/** O HEAD de cada repositório (a base de uma iteração). */
export const headsDoProjeto = (p: Projeto): Record<string, string> => Object.fromEntries(repositoriosDo(p).map((r) => [r.pasta, head(r.raiz)]));

/** A branch, para mostrar: `main`, ou `main (2 repositórios)`, ou `api: main · web: dev`. */
export function branchDoProjeto(p: Projeto): string {
  const repos = repositoriosDo(p);
  if (!repos.length) return '';
  const branches = repos.map((r) => ({ pasta: r.pasta, branch: branchAtual(r.raiz) }));
  if (!variosRepositorios(p)) return branches[0].branch;
  const iguais = branches.every((b) => b.branch === branches[0].branch);
  return iguais ? `${branches[0].branch} (${repos.length} repositório${repos.length > 1 ? 's' : ''})` : branches.map((b) => `${b.pasta}: ${b.branch}`).join(' · ');
}

/** O commit atual, para registros: `abc1234`, ou `api@abc1234 web@def5678`. */
export function commitDoProjeto(p: Projeto): string {
  const repos = repositoriosDo(p);
  if (!repos.length) return '–';
  if (!variosRepositorios(p)) return curto(head(repos[0].raiz)) || '–';
  return repos.map((r) => `${r.pasta}@${curto(head(r.raiz)) || '–'}`).join(' ');
}

/** Os repositórios que não estão na branch. */
export const foraDaBranch = (p: Projeto, branch: string) => repositoriosDo(p).filter((r) => branchAtual(r.raiz) !== branch);

/**
 * Deixa todos os repositórios na branch do loop. Para no primeiro que o git
 * recusar (os anteriores ficam na branch nova, o que é seguro: nada foi commitado).
 */
export function irParaBranchEmTodos(p: Projeto, branch: string): { mudancas: string[]; erro?: string } {
  const mudancas: string[] = [];
  for (const repo of foraDaBranch(p, branch)) {
    const antes = branchAtual(repo.raiz);
    const r = irParaBranch(repo.raiz, branch);
    const nome = repo.pasta === '.' ? '' : `${repo.pasta}: `;
    if (r.erro) return { mudancas, erro: `${nome}${r.erro}` };
    if (r.trocou) mudancas.push(`${nome}${r.criou ? 'branch criada' : 'trocou para a branch'} ${branch} (estava em ${antes})`);
  }
  return { mudancas };
}
