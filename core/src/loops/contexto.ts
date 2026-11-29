import path from 'node:path';
import type { Projeto } from '../projeto.js';
import { status } from '../util/git.js';
import { emCadaRepositorio, noProjeto } from '../repositorios.js';
import { AGENTES } from '../agentes/agentes.js';
import { lerConfig } from '../config.js';
import { arquivoDeAprendizados } from '../memoria/aprendizados.js';
import { limiteMaisProximo, OrcamentoEsgotado, orcamentoEsgotado } from './orcamento.js';
import { ehCotaEsgotada, ehFalhaDeLogin, type FimDeSessao, sessaoDoAgente } from '../agentes/sessao.js';
import { type CaminhosDoLoop, gravarLoop, limites, pastaDaSpec } from './loops.js';
import type { Monitor } from './monitor.js';
import type { Etapa, Fase, Iteracao, Limites, Loop, PassoIteracao } from './tipos.js';

/** O passo não entregou o que devia: abre recuperação. */
export class FalhaDoPasso extends Error {
  constructor(
    message: string,
    readonly detalhes: { cauda?: string[]; arquivo?: string } = {},
  ) {
    super(message);
  }
}

/** Só uma pessoa resolve: o loop fica `aguardando`. */
export class PrecisaPessoa extends Error {
  constructor(
    message: string,
    readonly oQueFazer: string,
  ) {
    super(message);
  }
}

/** A execução foi parada (controle.parar). */
export class Cancelado extends Error {
  constructor() {
    super('cancelado');
  }
}

export interface Contexto {
  projeto: Projeto;
  c: CaminhosDoLoop;
  loop: Loop;
  fase: Fase;
  etapa: Etapa;
  total: number;
  iteracao: Iteracao;
  passo: PassoIteracao;
  limites: Limites;
  monitor: Monitor;
  sinal: AbortSignal;
  sistema: string;
  /** Sessão em paralelo (proposta antecipada da próxima etapa). */
  paralelo?: Promise<void>;
}

export const pasta = (ctx: Contexto) => pastaDaSpec(ctx.c, ctx.etapa);
export const relativo = (ctx: Contexto, absoluto: string) => path.relative(ctx.projeto.raiz, absoluto) || '.';
export const pastaDoLoopRelativa = (ctx: Contexto) => relativo(ctx, ctx.c.pasta);

export const salvar = (ctx: Contexto) => gravarLoop(ctx.projeto, ctx.loop);

export function valoresBase(ctx: Contexto, etapa = ctx.etapa, fase = ctx.fase) {
  return {
    LOOP: ctx.loop.nome,
    NUMERO: etapa.numero,
    TOTAL: ctx.total,
    FASE: fase.nome,
    TITULO: etapa.titulo,
    DESCRICAO: etapa.descricao.replace(/\n/g, '\n> '),
    PASTA_SPEC: relativo(ctx, pastaDaSpec(ctx.c, etapa)),
    APRENDIZADOS: relativo(ctx, arquivoDeAprendizados(ctx.c)),
  };
}

/**
 * Uma sessão nova do Claude, com custo e turnos somados ao passo e aos totais.
 * Lança FalhaDoPasso se ela falhar depois das novas tentativas.
 */
export async function claude(
  ctx: Contexto,
  rotulo: string,
  tarefa: string,
  prompt: string,
  extras: { esquema?: object; spec?: string; paralela?: boolean } = {},
): Promise<FimDeSessao> {
  const { monitor, loop } = ctx;
  const passo = ctx.passo;
  const agente = loop.config.agente ?? 'claude';
  // nenhuma sessão nova depois que o orçamento acabou
  conferirOrcamento(ctx);
  const fim = await sessaoDoAgente({
    agente,
    seguranca: lerConfig(ctx.projeto).seguranca,
    rotulo,
    passo: passo.id,
    tarefa,
    spec: extras.spec ?? pasta(ctx),
    prompt,
    sistema: ctx.sistema,
    raiz: ctx.projeto.raiz,
    pasta: ctx.c.sessoes,
    modelo: loop.config.modelo || undefined,
    esquema: extras.esquema,
    timeoutMs: ctx.limites.sessaoMin * 60_000,
    ociosoMs: ctx.limites.sessaoOciosaMin * 60_000,
    sinal: ctx.sinal,
    aoAtividade: (a) =>
      extras.paralela ? monitor.log('claude', `[${rotulo}] ${a.ferramenta ?? ''} ${a.texto}`.trim()) : monitor.atividade(a),
    aoLog: (texto) => monitor.log('comando', texto),
    aoEsperar: (texto) => monitor.atualizar({ espera: texto }),
    aoComecar: (r) => !extras.paralela && monitor.inicioDeSessao(r, passo.id),
    aoTerminar: (s) => {
      monitor.fimDeSessao(s);
      if (!extras.paralela) passo.custo += s.custo;
      loop.totais.custo += s.custo;
      loop.totais.sessoes++;
      loop.totais.turnos += s.turnos;
      if (s.tokens) loop.totais.tokens = (loop.totais.tokens ?? 0) + s.tokens;
      if (s.premium) loop.totais.premium = (loop.totais.premium ?? 0) + s.premium;
      salvar(ctx);
    },
  });
  if (fim.cancelada || ctx.sinal.aborted) throw new Cancelado();
  if (!fim.ok) {
    const texto = `sessão do ${AGENTES[agente].nome} (${rotulo}) falhou: ${fim.erro}`;
    if (ehCotaEsgotada(texto))
      throw new PrecisaPessoa(texto, `a cota do ${AGENTES[agente].nome} acabou: espere a renovação, aumente o limite ou troque o agente do loop; depois continue`);
    if (ehFalhaDeLogin(texto)) throw new PrecisaPessoa(texto, `faça login no ${AGENTES[agente].nome} (${AGENTES[agente].login}) e continue o loop`);
    throw new FalhaDoPasso(texto, { arquivo: fim.arquivo });
  }
  return fim;
}

const avisados80 = new Set<string>();

/** Para antes de gastar mais quando o orçamento acabou; avisa uma vez ao passar de 80%. */
export function conferirOrcamento(ctx: Contexto) {
  const motivo = orcamentoEsgotado(ctx.loop);
  if (motivo) throw new OrcamentoEsgotado(motivo, ctx.loop.nome);
  const perto = limiteMaisProximo(ctx.loop);
  if (perto && perto.fracao >= 0.8 && !avisados80.has(`${ctx.loop.nome}:${perto.chave}`)) {
    avisados80.add(`${ctx.loop.nome}:${perto.chave}`);
    ctx.monitor.log('aviso', `orçamento: ${perto.nome} em ${Math.round(perto.fracao * 100)}% (${perto.texto})`);
  }
}

/** git status do escopo e da pasta do loop, para relatórios. */
export function estadoDoRepositorio(ctx: Contexto): string {
  if (!ctx.projeto.git) return '(sem git)';
  const caminhos = ctx.loop.config.escopo.length ? [...ctx.loop.config.escopo, pastaDoLoopRelativa(ctx)] : [];
  const linhas = emCadaRepositorio(ctx.projeto, caminhos, [], (r, c) =>
    status(r.raiz, c).map((l) => (r.pasta === '.' ? l : `${l.slice(0, 3)}${noProjeto(r.pasta, l.slice(3))}`)),
  ).flatMap(({ valor }) => valor);
  return linhas.length ? linhas.slice(0, 60).join('\n') : '(nada alterado)';
}

export { limites };
