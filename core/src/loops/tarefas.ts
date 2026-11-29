import path from 'node:path';
import { lerTexto } from '../util/arquivos.js';

export interface Tarefa {
  linha: number;
  feita: boolean;
  texto: string;
  /** Título do grupo (`## N. nome`) em que a tarefa está. */
  grupo?: string;
}

const TAREFA = /^\s*[-*] \[( |x|X)\] (.+)$/;
const GRUPO = /^#{2,3}\s+(.+)$/;

export function lerTarefas(pastaSpec: string): Tarefa[] {
  const texto = lerTexto(path.join(pastaSpec, 'tarefas.md'));
  if (!texto) return [];
  const tarefas: Tarefa[] = [];
  let grupo: string | undefined;
  texto.split('\n').forEach((linha, i) => {
    const g = GRUPO.exec(linha);
    if (g) grupo = g[1].trim();
    const t = TAREFA.exec(linha);
    if (t) tarefas.push({ linha: i + 1, feita: t[1] !== ' ', texto: t[2].trim(), grupo });
  });
  return tarefas;
}

export function progresso(pastaSpec: string) {
  const tarefas = lerTarefas(pastaSpec);
  const abertas = tarefas.filter((t) => !t.feita);
  return {
    feitas: tarefas.length - abertas.length,
    total: tarefas.length,
    atual: abertas[0]?.texto.replace(/^\d+(\.\d+)*\s+/, ''),
    abertas,
  };
}
