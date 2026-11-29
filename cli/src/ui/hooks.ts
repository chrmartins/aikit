import { useStdout } from 'ink';
import { useEffect, useState } from 'react';

/** Tamanho fixo (capturas de tela e testes). */
export const dimensoesFixas: { cols?: number; rows?: number } = {};

/** Colunas e linhas do terminal, atualizadas no resize. */
export function useDimensoes() {
  const { stdout } = useStdout();
  const [d, setD] = useState({ cols: stdout.columns ?? 100, rows: stdout.rows ?? 30 });
  if (dimensoesFixas.cols) return { cols: dimensoesFixas.cols, rows: dimensoesFixas.rows ?? 30 };
  useEffect(() => {
    const ao = () => setD({ cols: stdout.columns ?? 100, rows: stdout.rows ?? 30 });
    stdout.on('resize', ao);
    return () => {
      stdout.off('resize', ao);
    };
  }, [stdout]);
  // a interface ocupa o terminal inteiro (largura e altura reais, com um mínimo para não quebrar o layout)
  return { cols: Math.max(60, d.cols), rows: Math.max(16, d.rows) };
}

/** Re-renderiza a cada `ms` (cronômetros, spinners). */
export function useTique(ms = 1000) {
  const [agora, setAgora] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return agora;
}

/** Lê algo do disco a cada `ms` (as telas só leem os arquivos que o vigia grava). */
export function usePolling<T>(ler: () => T, ms = 1000, deps: unknown[] = []): T {
  const [valor, setValor] = useState<T>(ler);
  useEffect(() => {
    setValor(ler());
    const t = setInterval(() => setValor(ler()), ms);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return valor;
}
