/** Utilidades das telas: acesso à api, polling e formatos. */
import { useEffect, useRef, useState } from 'react';
import type { ApiAikit } from '../../src/api.ts';

declare global {
  interface Window {
    aikit: ApiAikit;
  }
}

export const api = (): ApiAikit => window.aikit;

/** Chama `buscar` agora e a cada `ms`; devolve o último valor. */
export function usePolling<T>(buscar: () => Promise<T>, ms: number, deps: unknown[] = []): T | undefined {
  const [valor, setValor] = useState<T>();
  const atual = useRef(buscar);
  atual.current = buscar;
  useEffect(() => {
    let vivo = true;
    let timer: ReturnType<typeof setTimeout>;
    const rodar = async () => {
      try {
        const v = await atual.current();
        if (vivo) setValor(v);
      } finally {
        if (vivo) timer = setTimeout(rodar, ms);
      }
    };
    void rodar();
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, ...deps]);
  return valor;
}

/** Um relógio que avança a cada `ms` (para cronômetros ao vivo). */
export function useTique(ms = 1000): number {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return agora;
}

const dois = (n: number) => String(n).padStart(2, '0');

export function duracao(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '–';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h${dois(m)}m${dois(s % 60)}s` : `${m}m${dois(s % 60)}s`;
}

export function duracaoCurta(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m${dois(s % 60)}s` : `${Math.floor(m / 60)}h${dois(m % 60)}m`;
}

/** $ 14,87 (o Claude Code informa o custo em dólares) */
export const usd = (v: number | undefined) => `$ ${(v ?? 0).toFixed(2).replace('.', ',')}`;
/** 12.345 tokens (o Codex e o Copilot informam tokens, não dólares) */
export const tokens = (v: number | undefined) => `${Math.round(v ?? 0).toLocaleString('pt-BR')} tokens`;
/** O gasto sempre com um valor: $ quando há custo, tokens quando há tokens; sem nada, zero na unidade do agente. */
/** R$ 10,45 */
export const brl = (v: number | undefined) => `R$ ${(v ?? 0).toFixed(2).replace('.', ',')}`;
/** Tokens × preço ($ por 1 milhão) × cotação (R$ por $): em reais com cotação; em dólares sem ela; sem preço, só tokens. */
export function comEstimativa(tok: number, preco: number | undefined, cot?: number): string {
  if (!preco) return tokens(tok);
  const dolares = (tok * preco) / 1_000_000;
  return `${tokens(tok)} · ≈ ${cot ? brl(dolares * cot) : usd(dolares)}`;
}
export function gasto(custo: number | undefined, tok?: number, agente?: string): string {
  const cot = precos.cotacao;
  if (custo) return cot ? `${usd(custo)} · ≈ ${brl(custo * cot)}` : usd(custo);
  const id = agente ?? 'claude';
  if (!tok && id === 'claude') return cot ? `${usd(0)} · ≈ ${brl(0)}` : usd(0);
  return comEstimativa(tok ?? 0, precos.porAgente[id], cot);
}
/** Preço do token de cada agente ($ por 1 milhão) e cotação do dólar, das preferências da máquina; o App atualiza. */
let precos: { porAgente: Partial<Record<string, number>>; cotacao?: number } = { porAgente: {} };
export const definirPrecos = (porAgente: Partial<Record<string, number>> | undefined, cotacao: number | undefined) => {
  precos = { porAgente: porAgente ?? {}, cotacao };
};
/** Tokens de um conjunto de sessões (só as do passo, quando informado). */
export const tokensDas = (sessoes: { passo: string; tokens?: number }[], passo?: string) =>
  sessoes.filter((s) => !passo || s.passo === passo).reduce((t, s) => t + (s.tokens ?? 0), 0);

export function hora(em: number | string | undefined): string {
  if (em === undefined) return '';
  const d = new Date(em);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
}

export function ha(em: number | string | undefined, agora = Date.now()): string {
  if (em === undefined) return '';
  const s = Math.max(0, Math.round((agora - new Date(em).getTime()) / 1000));
  if (s < 60) return 'agora';
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / 86400)} d`;
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export const classes = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ');
