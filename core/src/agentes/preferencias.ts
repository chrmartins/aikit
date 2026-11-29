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
import { noPath } from '../util/processo.js';
import { AGENTES, ehIdDeAgente, type IdAgente, IDS_DE_AGENTE } from './agentes.js';

export interface Preferencias {
  agente?: IdAgente;
  /** Modelo de cada agente (vazio = o padrão do agente). */
  modelos?: Partial<Record<IdAgente, string>>;
}

/** O arquivo de preferências da máquina (AIKIT_PREFERENCIAS troca, para os testes). */
export const arquivoDePreferencias = () => process.env.AIKIT_PREFERENCIAS ?? path.join(os.homedir(), '.aikit', 'preferencias.json');

export function lerPreferencias(): Preferencias {
  const p = lerJson<Preferencias>(arquivoDePreferencias()) ?? {};
  return { agente: ehIdDeAgente(p.agente) ? p.agente : undefined, modelos: p.modelos ?? {} };
}

export function gravarPreferencias(p: Preferencias) {
  gravarJson(arquivoDePreferencias(), p);
}

/** Troca o agente preferido e, se vier, o modelo dele. */
export function preferir(agente: IdAgente, modelo?: string) {
  const atual = lerPreferencias();
  const modelos = { ...atual.modelos };
  if (modelo !== undefined) modelos[agente] = modelo.trim();
  gravarPreferencias({ agente, modelos });
}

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
