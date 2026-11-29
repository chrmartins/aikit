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

export const usd = (v: number | undefined) => `US$ ${(v ?? 0).toFixed(2).replace('.', ',')}`;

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
