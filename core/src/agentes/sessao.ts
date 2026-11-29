/**
 * Uma sessão do agente sem interação, sempre nova, com o stream completo
 * guardado em arquivo. Tenta de novo quando a sessão termina com erro e espera
 * mais quando é limite de uso. Funciona igual para os três agentes.
 */
import path from 'node:path';
import type { Seguranca } from '../config.js';
import type { Atividade, Sessao } from '../loops/tipos.js';
import { carimbo, umaLinha } from '../util/formato.js';
import { esperar, executar } from '../util/processo.js';
import { AGENTES, concluirLeitura, type IdAgente, novaLeitura, type ResultadoDaSessao } from './agentes.js';
import { comandoDoAgente } from './preferencias.js';

type Json = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Resposta estruturada: a que o agente validou, ou o último bloco {...} do texto final. */
export function respostaEstruturada<T>(resultado: ResultadoDaSessao | undefined): T | undefined {
  if (!resultado) return undefined;
  if (ehObjeto(resultado.estruturado)) return resultado.estruturado as T;
  const texto = resultado.texto ?? '';
  const cerca = /```(?:json)?\s*(\{[\s\S]*?\})\s*```/g;
  let ultimo: string | undefined;
  for (let m = cerca.exec(texto); m; m = cerca.exec(texto)) ultimo = m[1];
  const candidato = ultimo ?? texto.slice(texto.indexOf('{'), texto.lastIndexOf('}') + 1);
  try {
    return candidato ? (JSON.parse(candidato) as T) : undefined;
  } catch {
    return undefined;
  }
}

export const ehLimiteDeUso = (texto: string) => /rate.?limit|usage limit|quota|overloaded|\b429\b|\b529\b|temporarily unavailable/i.test(texto);

/** Cota do mês esgotada: esperar alguns minutos não resolve. */
export const ehCotaEsgotada = (texto: string) => /quota_exceeded|session_quota_exceeded|exceeded your monthly quota|billing_not_configured/i.test(texto);

/** Falha de login: não adianta tentar de novo, só uma pessoa resolve. */
export const ehFalhaDeLogin = (texto: string) =>
  /not logged in|invalid api key|\b401\b|authentication failed|unauthorized|please (log ?in|login|sign in)|run .*login/i.test(texto);

export const ESPERAS_MS = () => {
  const base = Number(process.env.AIKIT_ESPERA_MS);
  return Number.isFinite(base) && base >= 0 && process.env.AIKIT_ESPERA_MS ? [base, base] : [30_000, 120_000];
};
const ESPERA_LIMITE_MS = 10 * 60_000;

export interface OpcoesDeSessao {
  agente: IdAgente;
  rotulo: string;
  /** Passo da iteração (ou "planejar"), para agrupar as sessões. */
  passo: string;
  tarefa: string;
  /** Pasta absoluta da spec (vai na linha [aikit] para o agente falso). */
  spec?: string;
  prompt: string;
  sistema?: string;
  raiz: string;
  /** Pasta que recebe o stream (<HHmmss>-<rotulo>.jsonl). */
  pasta: string;
  modelo?: string;
  esquema?: object;
  seguranca?: Seguranca;
  timeoutMs: number;
  ociosoMs?: number;
  sinal?: AbortSignal;
  aoAtividade?: (a: Atividade) => void;
  aoLog?: (texto: string) => void;
  aoEsperar?: (texto: string | undefined) => void;
  aoComecar?: (rotulo: string) => void;
  aoTerminar?: (s: Sessao) => void;
}

export interface FimDeSessao {
  ok: boolean;
  resultado?: ResultadoDaSessao;
  arquivo: string;
  erro?: string;
  cancelada: boolean;
}

export async function sessaoDoAgente(o: OpcoesDeSessao): Promise<FimDeSessao> {
  const definicao = AGENTES[o.agente];
  const esperas = ESPERAS_MS();
  let ultimo: FimDeSessao = { ok: false, arquivo: '', cancelada: false };
  for (let tentativa = 1; tentativa <= esperas.length + 1; tentativa++) {
    const rotulo = tentativa > 1 ? `${o.rotulo}#${tentativa}` : o.rotulo;
    const arquivo = path.join(o.pasta, `${carimbo()}-${rotulo.replace(/[^\w.-]+/g, '_')}.jsonl`);
    const leitura = novaLeitura();
    const inicio = Date.now();
    o.aoComecar?.(rotulo);
    o.aoLog?.(`${definicao.binario} (${rotulo}${o.modelo ? ` · ${o.modelo}` : ''}) → ${path.relative(o.raiz, arquivo)}`);
    const [bin, args] = comandoDoAgente(o.agente, definicao.argumentos(o));
    const saida = await executar(bin, args, {
      cwd: o.raiz,
      timeoutMs: o.timeoutMs,
      ociosoMs: o.ociosoMs,
      arquivo,
      sinal: o.sinal,
      aoLer: (linha, fluxo) => {
        if (fluxo === 'err') {
          if (leitura.erros.length < 100 && linha.trim()) leitura.erros.push(linha);
          return;
        }
        definicao.lerLinha(linha, leitura, o.raiz).forEach((a) => o.aoAtividade?.(a));
      },
    });
    // o stderr de quem terminou bem é só ruído (avisos, progresso)
    if (saida.codigo === 0 && !leitura.resultado) leitura.erros = leitura.erros.filter((e) => /error|erro|fail/i.test(e) && !leitura.ultimoTexto);
    const resultado = concluirLeitura(leitura, saida.codigo);
    const cancelada = saida.cancelado;
    const ok = !resultado.erro && saida.codigo === 0;
    const erro = ok
      ? undefined
      : cancelada
        ? 'cancelada'
        : saida.estourou
          ? 'a sessão passou do limite de tempo (ou ficou sem nenhum sinal) e foi encerrada'
          : umaLinha(resultado.texto || leitura.erros.slice(-3).join(' ') || `${definicao.binario} saiu com código ${saida.codigo}`, 300);
    o.aoTerminar?.({
      rotulo,
      passo: o.passo,
      tentativa,
      ok,
      erro,
      custo: resultado.custo ?? 0,
      turnos: resultado.turnos ?? 0,
      tokens: resultado.tokens,
      premium: resultado.premium,
      agente: o.agente,
      modelo: o.modelo || undefined,
      duracaoMs: saida.duracaoMs,
      inicio,
      fim: Date.now(),
    });
    ultimo = { ok, resultado, arquivo, erro, cancelada };
    if (ok || cancelada || o.sinal?.aborted) return ultimo;
    if (ehFalhaDeLogin(`${erro} ${leitura.erros.join(' ')}`) || ehCotaEsgotada(`${erro} ${leitura.erros.join(' ')}`)) return ultimo;
    if (tentativa > esperas.length) break;
    const limite = ehLimiteDeUso(`${resultado.texto ?? ''} ${leitura.erros.join(' ')} ${resultado.status ?? ''}`);
    const espera = limite ? ESPERA_LIMITE_MS : esperas[tentativa - 1];
    o.aoEsperar?.(`${limite ? 'aguardando o limite de uso' : `a sessão do ${definicao.nome} falhou`}; nova tentativa em ${Math.round(espera / 1000)}s`);
    await esperar(espera, o.sinal);
    o.aoEsperar?.(undefined);
    if (o.sinal?.aborted) return { ...ultimo, cancelada: true };
  }
  return ultimo;
}
