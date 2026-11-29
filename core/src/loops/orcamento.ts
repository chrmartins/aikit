/**
 * O orçamento de um loop: limites de custo (US$), tempo de trabalho (horas),
 * tokens e requisições premium. Cada agente informa uma coisa: o Claude Code,
 * o custo; o Codex e o Copilot, os tokens; o Copilot, as requisições premium.
 * O tempo vale para todos.
 *
 * O aikit confere antes de cada passo e antes de cada sessão: quando um limite
 * é atingido, nenhuma sessão nova começa e o loop pausa. A sessão em andamento
 * termina (o que ela já fez fica no disco), então o gasto pode passar um pouco
 * do limite, no máximo o de uma sessão.
 */
import type { IdAgente } from '../agentes/agentes.js';
import { duracao, usd } from '../util/formato.js';
import type { Loop, Orcamento } from './tipos.js';

export class OrcamentoEsgotado extends Error {
  readonly oQueFazer: string;
  constructor(motivo: string, nome: string) {
    super(motivo);
    this.oQueFazer = `aumente o orçamento (aikit loops:orcamento --loop=${nome} …, ou no painel do loop) e continue`;
  }
}

export interface Consumo {
  custo: number;
  horas: number;
  tokens: number;
  premium: number;
}

export const consumo = (loop: Loop): Consumo => ({
  custo: loop.totais.custo,
  horas: loop.totais.duracaoMs / 3_600_000,
  tokens: loop.totais.tokens ?? 0,
  premium: loop.totais.premium ?? 0,
});

const formatar: Record<keyof Orcamento, (v: number) => string> = {
  custo: (v) => usd(v),
  horas: (v) => duracao(v * 3_600_000),
  tokens: (v) => `${Math.round(v).toLocaleString('pt-BR')} tokens`,
  premium: (v) => `${Math.round(v)} requisições premium`,
};

const NOME: Record<keyof Orcamento, string> = { custo: 'custo', horas: 'tempo', tokens: 'tokens', premium: 'requisições premium' };

export interface Limite {
  chave: keyof Orcamento;
  nome: string;
  usado: number;
  limite: number;
  /** De 0 a 1 (pode passar de 1). */
  fracao: number;
  texto: string;
}

/** Cada limite definido, com o quanto já foi usado. */
export function limitesDoOrcamento(loop: Loop): Limite[] {
  const o = loop.config.orcamento;
  if (!o) return [];
  const c = consumo(loop);
  return (Object.keys(NOME) as (keyof Orcamento)[])
    .filter((k) => typeof o[k] === 'number' && (o[k] as number) > 0)
    .map((k) => {
      const limite = o[k] as number;
      return { chave: k, nome: NOME[k], usado: c[k], limite, fracao: c[k] / limite, texto: `${formatar[k](c[k])} de ${formatar[k](limite)}` };
    });
}

/** O motivo de o orçamento ter acabado, ou undefined se ainda há folga. */
export function orcamentoEsgotado(loop: Loop): string | undefined {
  const esgotados = limitesDoOrcamento(loop).filter((l) => l.fracao >= 1);
  return esgotados.length ? `o orçamento do loop acabou: ${esgotados.map((l) => `${l.nome} ${l.texto}`).join('; ')}` : undefined;
}

/** O limite mais próximo de acabar (para a interface e para o aviso de 80%). */
export const limiteMaisProximo = (loop: Loop): Limite | undefined => limitesDoOrcamento(loop).sort((a, b) => b.fracao - a.fracao)[0];

/** Os limites que o agente do loop não informa (e que, por isso, nunca seriam atingidos). */
export function limitesSemMedida(orcamento: Orcamento | undefined, agente: IdAgente): (keyof Orcamento)[] {
  if (!orcamento) return [];
  const mede: Record<IdAgente, (keyof Orcamento)[]> = {
    claude: ['custo', 'horas'],
    codex: ['tokens', 'horas'],
    copilot: ['tokens', 'premium', 'horas'],
  };
  return (Object.keys(orcamento) as (keyof Orcamento)[]).filter((k) => (orcamento[k] ?? 0) > 0 && !mede[agente].includes(k));
}

/** Lê "30" ou "30,5" como número positivo (vazio ou 0 = sem limite). */
export function lerLimite(texto: string | undefined): number | undefined {
  if (texto === undefined || texto.trim() === '') return undefined;
  const n = Number(texto.replace(',', '.'));
  if (!Number.isFinite(n) || n < 0) throw new Error(`valor inválido para o orçamento: ${texto}`);
  return n > 0 ? n : undefined;
}

/** Junta um orçamento novo ao atual: valor numérico define, 0 remove, undefined mantém. */
export function juntarOrcamento(atual: Orcamento | undefined, novo: Partial<Record<keyof Orcamento, number | null>>): Orcamento | undefined {
  const r: Orcamento = { ...atual };
  for (const k of Object.keys(novo) as (keyof Orcamento)[]) {
    const v = novo[k];
    if (v === undefined) continue;
    if (v === null || v <= 0) delete r[k];
    else r[k] = v;
  }
  return Object.keys(r).length ? r : undefined;
}
