/** Dias corridos de um período de cobrança, contando o primeiro e o último dia. */
export function diasDoPeriodo(inicio: Date, fim: Date): number {
  const um = Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), inicio.getUTCDate());
  const outro = Date.UTC(fim.getUTCFullYear(), fim.getUTCMonth(), fim.getUTCDate());
  return Math.round((outro - um) / 86_400_000);
}

/** O último dia do mês de uma data (1 a 31). */
export function ultimoDiaDoMes(data: Date): number {
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), 0)).getUTCDate();
}
