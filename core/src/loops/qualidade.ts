/**
 * As garantias de qualidade de uma etapa, além das tarefas marcadas:
 *
 * - a spec tem critérios de aceite (dado / quando / então);
 * - o Aplicar mudou algum arquivo do escopo;
 * - nenhum arquivo de teste sumiu e nenhum teste foi desativado;
 * - (opcional) a etapa trouxe teste novo ou alterado.
 *
 * Valem para os loops com `config.qualidade` (os novos). Sem git, só os
 * critérios são conferidos.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ARQUIVO_DE_TESTE, arquivosDoEscopo, arquivosMudadosDesde, linhasAdicionadasDesde, TESTE_DESATIVADO } from '../util/git.js';
import { umaLinha } from '../util/formato.js';
import type { Contexto } from './contexto.js';
import { pastaDoLoopRelativa } from './contexto.js';
import type { Projeto } from '../projeto.js';
import { emCadaRepositorio, noProjeto } from '../repositorios.js';
import type { CaminhosDoLoop } from './loops.js';
import type { Loop, Qualidade } from './tipos.js';

export const qualidadeDe = (ctx: Contexto): Qualidade | undefined => ctx.loop.config.qualidade;

/** A spec tem a seção de critérios de aceite (na proposta ou, numa spec pronta, nas tarefas). */
export function temCriterios(pastaDaSpec: string): boolean {
  const ler = (arquivo: string) => {
    try {
      return fs.readFileSync(path.join(pastaDaSpec, arquivo), 'utf8');
    } catch {
      return '';
    }
  };
  return /^#{2,3}\s*crit[ée]rios de aceite/im.test(`${ler('proposta.md')}\n${ler('tarefas.md')}`);
}

const escopo = (ctx: Contexto) => ctx.loop.config.escopo;
const excluir = (ctx: Contexto) => [pastaDoLoopRelativa(ctx), path.join(path.dirname(path.dirname(pastaDoLoopRelativa(ctx))), '.gitignore')];

/** Quantos arquivos de teste o escopo tem agora (fora a pasta do loop). */
export function contarArquivosDeTeste(projeto: Projeto, loop: Loop, c: CaminhosDoLoop): number {
  if (!projeto.git) return 0;
  const pastaDoLoop = path.relative(projeto.raiz, c.pasta);
  return emCadaRepositorio(projeto, loop.config.escopo, [pastaDoLoop], (r, caminhos, fora) => arquivosDoEscopo(r.raiz, caminhos, fora))
    .flatMap(({ valor }) => valor)
    .filter((a) => ARQUIVO_DE_TESTE.test(a)).length;
}

/** O ponto de partida da iteração neste repositório. */
const baseDe = (ctx: Contexto, pasta: string) => ctx.iteracao.bases?.[pasta] ?? (pasta === '.' ? ctx.iteracao.commitInicial : '');

/** Arquivos mudados desde o início da iteração, em todos os repositórios (relativos à raiz do projeto). */
export function arquivosMudadosNaIteracao(ctx: Contexto, caminhos: string[], fora: string[]): string[] {
  return emCadaRepositorio(ctx.projeto, caminhos, fora, (r, c, e) => arquivosMudadosDesde(r.raiz, baseDe(ctx, r.pasta), c, e).map((a) => noProjeto(r.pasta, a))).flatMap(
    ({ valor }) => valor,
  );
}

function linhasAdicionadasNaIteracao(ctx: Contexto, caminhos: string[], fora: string[]) {
  return emCadaRepositorio(ctx.projeto, caminhos, fora, (r, c, e) =>
    linhasAdicionadasDesde(r.raiz, baseDe(ctx, r.pasta), c, e).map((l) => ({ ...l, arquivo: noProjeto(r.pasta, l.arquivo) })),
  ).flatMap(({ valor }) => valor);
}

export interface Conferencia {
  /** O que impede a entrega (vira falha do passo). */
  problemas: string[];
  /** O que vale registrar, mas não impede (vira "aviso"). */
  avisos: string[];
  mudados: string[];
  testesMudados: string[];
}

/** Confere o que o Aplicar entregou contra o ponto de partida da iteração. */
export function conferirEntrega(ctx: Contexto): Conferencia {
  const q = qualidadeDe(ctx);
  const vazio: Conferencia = { problemas: [], avisos: [], mudados: [], testesMudados: [] };
  if (!q || !ctx.projeto.git) return vazio;
  const mudados = arquivosMudadosNaIteracao(ctx, escopo(ctx), excluir(ctx));
  const testesMudados = mudados.filter((a) => ARQUIVO_DE_TESTE.test(a));
  const problemas: string[] = [];
  const avisos: string[] = [];

  if (!mudados.length) problemas.push('as tarefas foram marcadas, mas nenhum arquivo do escopo mudou');

  const antes = ctx.iteracao.arquivosDeTeste;
  const agora = contarArquivosDeTeste(ctx.projeto, ctx.loop, ctx.c);
  if (antes !== undefined && agora < antes) problemas.push(`${antes - agora} arquivo(s) de teste sumiram (eram ${antes}, agora são ${agora})`);

  const desativados = linhasAdicionadasNaIteracao(ctx, escopo(ctx), excluir(ctx)).filter((l) => ARQUIVO_DE_TESTE.test(l.arquivo) && TESTE_DESATIVADO.test(l.linha));
  for (const d of desativados.slice(0, 5)) problemas.push(`teste desativado ou isolado em ${d.arquivo}: ${umaLinha(d.linha.trim(), 100)}`);

  if (mudados.length && !testesMudados.length) {
    const texto = 'nenhum teste novo ou alterado nesta etapa';
    if (q.exigirTestes) problemas.push(texto);
    else avisos.push(texto);
  }
  return { problemas, avisos, mudados, testesMudados };
}

/** Texto para os prompts: o que a conferência encontrou. */
export const textoDaConferencia = (c: Conferencia) =>
  [...c.problemas.map((p) => `- PROBLEMA: ${p}`), ...c.avisos.map((a) => `- aviso: ${a}`)].join('\n') || '- nada a apontar';
