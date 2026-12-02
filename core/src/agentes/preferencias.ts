/**
 * Qual agente e qual modelo usar. Cada máquina tem o seu (o que está instalado
 * e logado nela), guardado em ~/.aikit/preferencias.json. Cada loop guarda o
 * agente e o modelo com que foi criado, e pode trocar depois.
 */
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { ARGS_NODE, NODE } from '../projeto.js';
import { gravarJson, lerJson } from '../util/arquivos.js';
import { usarPrecos } from '../util/formato.js';
import { noPath } from '../util/processo.js';
import { AGENTES, ehIdDeAgente, type IdAgente, IDS_DE_AGENTE } from './agentes.js';

export interface Preferencias {
  agente?: IdAgente;
  /** Modelo de cada agente (vazio = o padrão do agente). */
  modelos?: Partial<Record<IdAgente, string>>;
  /**
   * Preço do token de cada agente, em dólares por 1 milhão de tokens, para estimar
   * o gasto dos agentes que só informam tokens (Codex, Copilot). Sem valor: só tokens.
   */
  precos?: Partial<Record<IdAgente, number>>;
  /** Cotação do dólar em reais (R$ por US$ 1), para mostrar o gasto em reais. Sem valor: em dólares. */
  cotacao?: number;
}

/**
 * Valores já preenchidos (referência de 02/12/2026; a pessoa altera quando mudarem):
 * - Copilot: média de $3,00 por 1 milhão de tokens. O Claude Sonnet 5.5 no Copilot custa
 *   $2,00 de entrada e $10,00 de saída por 1 milhão; o aikit soma entrada e saída, e
 *   numa sessão de agente uns 12% dos tokens são de saída.
 * - Dólar: R$ 5,59 (venda do dólar comercial em 01/12/2026).
 */
export const PRECOS_PADRAO: Partial<Record<IdAgente, number>> = { copilot: 3 };
export const COTACAO_PADRAO = 5.59;
export const REFERENCIA_DOS_VALORES = '02/12/2026';

/** O arquivo de preferências da máquina (AIKIT_PREFERENCIAS troca, para os testes). */
export const arquivoDePreferencias = () => process.env.AIKIT_PREFERENCIAS ?? path.join(os.homedir(), '.aikit', 'preferencias.json');

export function lerPreferencias(): Preferencias {
  const p = lerJson<Preferencias>(arquivoDePreferencias()) ?? {};
  // 0 gravado = a pessoa desligou; sem valor gravado = o padrão
  return { agente: ehIdDeAgente(p.agente) ? p.agente : undefined, modelos: p.modelos ?? {}, precos: { ...PRECOS_PADRAO, ...p.precos }, cotacao: p.cotacao ?? COTACAO_PADRAO };
}

export function gravarPreferencias(p: Preferencias) {
  gravarJson(arquivoDePreferencias(), p);
}

/** Troca o agente preferido e, se vier, o modelo dele. */
export function preferir(agente: IdAgente, modelo?: string) {
  const atual = lerPreferencias();
  const modelos = { ...atual.modelos };
  if (modelo !== undefined) modelos[agente] = modelo.trim();
  gravarPreferencias({ ...atual, agente, modelos });
}

/** Define o preço do token de um agente (dólares por 1 milhão de tokens); 0 ou vazio remove. */
export function definirPrecoDoToken(agente: IdAgente, valor: number | undefined) {
  if (valor !== undefined && (!Number.isFinite(valor) || valor < 0)) throw new Error('o preço precisa ser um número maior ou igual a zero');
  const atual = lerPreferencias();
  // 0 fica gravado: desliga a estimativa (sem valor, voltaria o padrão)
  gravarPreferencias({ ...atual, precos: { ...atual.precos, [agente]: valor ?? 0 } });
}

/** Define a cotação do dólar (R$ por US$ 1); 0 ou vazio remove (o gasto volta a aparecer em dólares). */
export function definirCotacao(valor: number | undefined) {
  if (valor !== undefined && (!Number.isFinite(valor) || valor < 0)) throw new Error('a cotação precisa ser um número maior ou igual a zero');
  const atual = lerPreferencias();
  gravarPreferencias({ ...atual, cotacao: valor ?? 0 });
}

/** O preço do token de um agente nesta máquina (dólares por 1 milhão), se definido. */
export const precoDoToken = (agente: IdAgente) => lerPreferencias().precos?.[agente] || undefined;

// as telas e o CLI formatam o gasto com o preço desta máquina (relido a cada 2 s, no máximo)
let cache: { em: number; p: Preferencias } | undefined;
const atuais = () => {
  if (!cache || Date.now() - cache.em > 2000) cache = { em: Date.now(), p: lerPreferencias() };
  return cache.p;
};
usarPrecos({ preco: (agente) => atuais().precos?.[agente as IdAgente], cotacao: () => atuais().cotacao });

/** A linha de comando de um agente: o executável (ou o da variável) e os argumentos. */
export function comandoDoAgente(agente: IdAgente, args: string[]): [string, string[]] {
  const bin = process.env[AGENTES[agente].variavel] || AGENTES[agente].binario;
  // um agente em .ts/.js (o falso dos testes) roda com o node
  return /\.(m?js|ts)$/.test(bin) ? [NODE, [...ARGS_NODE, bin, ...args]] : [bin, args];
}

export interface AgenteNaMaquina {
  id: IdAgente;
  nome: string;
  instalado: boolean;
  /** Onde está o executável (ou a variável que o troca). */
  onde?: string;
  versao?: string;
  instalar: string;
}

const versoes = new Map<string, { versao?: string; em: number }>();

/** Quais agentes estão instalados nesta máquina. `comVersao` pergunta a versão a cada um (mais lento). */
export function detectarAgentes(comVersao = false): AgenteNaMaquina[] {
  return IDS_DE_AGENTE.map((id) => {
    const a = AGENTES[id];
    const trocado = process.env[a.variavel];
    const onde = trocado ? `${a.variavel}=${trocado}` : noPath(a.binario);
    let versao: string | undefined;
    if (onde && comVersao && !trocado) {
      // perguntar a versão custa um processo: guarda por alguns minutos (a interface consulta sempre)
      const guardada = versoes.get(onde);
      if (guardada && Date.now() - guardada.em < 5 * 60_000) versao = guardada.versao;
      else {
        const r = spawnSync(a.binario, ['--version'], { encoding: 'utf8', timeout: 5000 });
        versao = r.status === 0 ? r.stdout.trim().split('\n')[0] : undefined;
        versoes.set(onde, { versao, em: Date.now() });
      }
    }
    return { id, nome: a.nome, instalado: !!onde, onde: onde ?? undefined, versao, instalar: a.instalar };
  });
}

/** O agente a usar quando nada foi escolhido: o preferido; senão, o primeiro instalado; senão, o Claude Code. */
export function agentePadrao(): IdAgente {
  const p = lerPreferencias();
  if (p.agente) return p.agente;
  return detectarAgentes().find((a) => a.instalado)?.id ?? 'claude';
}

/** O modelo preferido de um agente nesta máquina (vazio = o padrão do agente). */
export const modeloPreferido = (agente: IdAgente) => lerPreferencias().modelos?.[agente] ?? '';

export const agenteInstalado = (agente: IdAgente) => detectarAgentes().find((a) => a.id === agente)?.instalado ?? false;
