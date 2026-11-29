/**
 * Aprendizados de um loop: o que uma sessão descobre e a próxima precisa saber
 * (armadilhas, comandos, convenções, decisões). Cada sessão começa sem memória,
 * então o que fica aqui vai para o prompt de todas as sessões seguintes.
 *
 * Escrevem nele: o agente (quando descobre algo não óbvio) e o aikit (cada
 * recuperação que resolveu). O arquivo fica na pasta do loop e vai nos commits.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { CaminhosDoLoop } from '../loops/loops.js';
import { umaLinha } from '../util/formato.js';

export const arquivoDeAprendizados = (c: CaminhosDoLoop) => path.join(c.pasta, 'aprendizados.md');

const CABECALHO = (nome: string) =>
  `# Aprendizados do loop ${nome}\n\nO que uma sessão descobriu e as próximas precisam saber. Uma linha por aprendizado:\n\`- [etapa N · origem] o aprendizado\`.\n\n`;

/** Acrescenta um aprendizado (cria o arquivo com o cabeçalho na primeira vez). */
export function registrarAprendizado(c: CaminhosDoLoop, a: { etapa?: number; origem: string; texto: string }) {
  const arquivo = arquivoDeAprendizados(c);
  if (!fs.existsSync(arquivo)) {
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    fs.writeFileSync(arquivo, CABECALHO(path.basename(c.pasta)));
  }
  fs.appendFileSync(arquivo, `- [${a.etapa ? `etapa ${a.etapa} · ` : ''}${a.origem}] ${umaLinha(a.texto, 400)}\n`);
}

/** As linhas de aprendizado (sem o cabeçalho). */
export function linhasDeAprendizado(c: CaminhosDoLoop): string[] {
  try {
    return fs
      .readFileSync(arquivoDeAprendizados(c), 'utf8')
      .split('\n')
      .filter((l) => /^\s*[-*] /.test(l));
  } catch {
    return [];
  }
}

/** Os aprendizados mais recentes que cabem em `maxCaracteres` (os prompts não podem crescer sem limite). */
export function aprendizadosParaPrompt(c: CaminhosDoLoop, maxCaracteres = 6000): string {
  const linhas = linhasDeAprendizado(c);
  const saida: string[] = [];
  let total = 0;
  for (const l of [...linhas].reverse()) {
    if (total + l.length > maxCaracteres) break;
    saida.unshift(l);
    total += l.length + 1;
  }
  const omitidos = linhas.length - saida.length;
  return [...(omitidos ? [`(${omitidos} aprendizado(s) mais antigo(s) omitido(s); veja o arquivo)`] : []), ...saida].join('\n');
}
