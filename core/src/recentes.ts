/**
 * Os projetos abertos recentemente nesta máquina (~/.aikit/projetos-recentes.json),
 * para escolher em que projeto trabalhar sem digitar o caminho.
 */
import fs from 'node:fs';
import path from 'node:path';
import { arquivoDePreferencias } from './agentes/preferencias.js';
import { listarLoops, statusEfetivo } from './loops/loops.js';
import { abrirProjeto } from './projeto.js';
import { gravarJson, lerJson } from './util/arquivos.js';
import { til } from './util/formato.js';
import { branchDoProjeto } from './repositorios.js';

const MAXIMO = 12;

export const arquivoDeRecentes = () => path.join(path.dirname(arquivoDePreferencias()), 'projetos-recentes.json');

interface Registro {
  raiz: string;
  abertoEm: string;
}

const lerRegistros = (): Registro[] => (lerJson<Registro[]>(arquivoDeRecentes()) ?? []).filter((r) => typeof r?.raiz === 'string');

/** Marca o projeto como aberto agora (vai para o topo da lista). */
export function registrarProjeto(raiz: string) {
  const resto = lerRegistros().filter((r) => r.raiz !== raiz);
  gravarJson(arquivoDeRecentes(), [{ raiz, abertoEm: new Date().toISOString() }, ...resto].slice(0, MAXIMO));
}

export function esquecerProjeto(raiz: string) {
  gravarJson(arquivoDeRecentes(), lerRegistros().filter((r) => r.raiz !== raiz));
}

export interface ProjetoRecente {
  raiz: string;
  raizCurta: string;
  nome: string;
  abertoEm: string;
  /** A pasta ainda existe. */
  existe: boolean;
  git: boolean;
  branch: string;
  loops: number;
  /** Loops que pedem atenção (aguardando você ou falhou). */
  atencao: number;
}

export function projetosRecentes(): ProjetoRecente[] {
  return lerRegistros().map((r) => {
    const existe = fs.existsSync(r.raiz);
    const base = { raiz: r.raiz, raizCurta: til(r.raiz), nome: path.basename(r.raiz), abertoEm: r.abertoEm, existe, git: false, branch: '', loops: 0, atencao: 0 };
    if (!existe) return base;
    const p = abrirProjeto(r.raiz);
    const loops = listarLoops(p);
    return {
      ...base,
      git: p.git,
      branch: branchDoProjeto(p),
      loops: loops.length,
      atencao: loops.filter((l) => ['aguardando', 'falhou'].includes(statusEfetivo(p, l))).length,
    };
  });
}

/** O projeto aberto por último que ainda existe. */
export const ultimoProjeto = (): string | undefined => lerRegistros().find((r) => fs.existsSync(r.raiz))?.raiz;
