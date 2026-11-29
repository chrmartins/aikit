export const normalizar = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const termosDe = (consulta: string) => normalizar(consulta).split(/\s+/).filter(Boolean);

export interface Pesquisavel {
  nome: string;
  descricao: string;
  palavras?: string[];
}

/** Todos os termos precisam aparecer no grupo + item ("testes unitarios"). */
export function casa(item: Pesquisavel, grupo: { titulo: string; palavras?: string[] } | undefined, termos: string[]) {
  if (!termos.length) return true;
  const palheiro = normalizar([grupo?.titulo ?? '', ...(grupo?.palavras ?? []), item.nome, item.descricao, ...(item.palavras ?? [])].join(' '));
  return termos.every((t) => palheiro.includes(t));
}
