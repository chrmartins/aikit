/**
 * A esteira de testes: estágios em sequência (unitários → funcionais →
 * integrados); dentro de um estágio, suítes em sequência ou em paralelo.
 * Um estágio pode preparar o ambiente antes (`antes`) e desfazê-lo depois
 * (`depois`, que roda sempre). Grava o registro (.aikit/testes/<id>.json) e o
 * log completo (.aikit/testes/<id>.log).
 */
import fs from 'node:fs';
import path from 'node:path';
import { type ConfigAikit, estagiosDaEsteira, type TipoDeTeste } from '../config.js';
import type { Projeto } from '../projeto.js';
import { anexarLinha, gravarJson, lerJson } from '../util/arquivos.js';
import { carimboLongo, hora, mensagemDeErro, umaLinha } from '../util/formato.js';
import { usuario } from '../util/git.js';
import { branchDoProjeto, commitDoProjeto } from '../repositorios.js';
import { executarNoShell } from '../util/processo.js';

export type SituacaoDeTeste = 'pendente' | 'rodando' | 'ok' | 'aviso' | 'falhou' | 'pulado';
export type Desfecho = 'executando' | 'sucesso' | 'avisos' | 'falha' | 'cancelado';

export interface SuiteExecutada {
  id: string;
  nome: string;
  comando: string;
  pasta: string;
  opcional?: boolean;
  situacao: SituacaoDeTeste;
  inicio?: number;
  fim?: number;
  duracaoMs?: number;
  detalhe?: string;
  /** As últimas linhas da saída. */
  saida: string[];
}

export interface EstagioExecutado {
  id: string;
  nome: string;
  tipo: TipoDeTeste;
  paralelo?: boolean;
  /** O preparo do ambiente (`antes`), quando o estágio tem. */
  preparo?: SuiteExecutada;
  suites: SuiteExecutada[];
  /** O encerramento do ambiente (`depois`), quando o estágio tem. */
  encerramento?: SuiteExecutada;
}

export interface RegistroDeTeste {
  id: string;
  /** Quem pediu: "manual" ou "loop <nome>". */
  origem: string;
  /** Os tipos pedidos (vazio = a esteira completa). */
  tipos: TipoDeTeste[];
  inicio: string;
  fim?: string;
  branch: string;
  commit: string;
  quem: string;
  desfecho: Desfecho;
  mensagem?: string;
  avisos: string[];
  /** Caminho do log, relativo à raiz. */
  log: string;
  estagios: EstagioExecutado[];
  /** A suíte que falhou (para quem precisa corrigir). */
  falha?: { estagio: string; suite: string; comando: string; pasta: string; cauda: string[] };
}

const MAX_SAIDA = 60;
const AVISO = /\b(warn(ing)?|aviso)\b/i;

export const pastaDeTestes = (projeto: Projeto) => path.join(projeto.aikit, 'testes');

export function listarExecucoes(projeto: Projeto): RegistroDeTeste[] {
  const pasta = pastaDeTestes(projeto);
  let arquivos: string[] = [];
  try {
    arquivos = fs.readdirSync(pasta).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return arquivos
    .map((f) => lerJson<RegistroDeTeste>(path.join(pasta, f)))
    .filter((r): r is RegistroDeTeste => !!r?.estagios)
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
}

export const lerExecucao = (projeto: Projeto, id: string) => lerJson<RegistroDeTeste>(path.join(pastaDeTestes(projeto), `${id}.json`));

/** As suítes de um estágio, com o preparo e o encerramento. */
export const passosDoEstagio = (e: EstagioExecutado) => [e.preparo, ...e.suites, e.encerramento].filter((x): x is SuiteExecutada => !!x);

export const todasAsSuites = (r: RegistroDeTeste) => r.estagios.flatMap((e) => e.suites);

export function situacaoDoEstagio(e: EstagioExecutado): SituacaoDeTeste {
  const s = [e.preparo, ...e.suites].filter((x): x is SuiteExecutada => !!x).map((x) => x.situacao);
  if (s.includes('falhou')) return 'falhou';
  if (s.includes('rodando') || e.encerramento?.situacao === 'rodando') return 'rodando';
  if (s.every((x) => x === 'pulado')) return 'pulado';
  if (s.every((x) => x === 'pendente')) return 'pendente';
  if (s.some((x) => x === 'pendente')) return 'rodando';
  return s.includes('aviso') || e.encerramento?.situacao === 'aviso' ? 'aviso' : 'ok';
}

export interface OpcoesDaEsteira {
  /** Só os estágios destes tipos (vazio = todos). */
  tipos?: TipoDeTeste[];
  origem?: string;
  aoMudar?: (r: RegistroDeTeste) => void;
  aoLog?: (linha: string) => void;
  sinal?: AbortSignal;
  /** Tempo máximo de cada comando. */
  timeoutMs?: number;
}

const suite = (id: string, nome: string, comando: string, pasta = '.', opcional?: boolean): SuiteExecutada => ({
  id,
  nome,
  comando,
  pasta,
  opcional,
  situacao: 'pendente',
  saida: [],
});

export function novoRegistro(projeto: Projeto, config: ConfigAikit, o: Pick<OpcoesDaEsteira, 'tipos' | 'origem'> = {}): RegistroDeTeste {
  const tipos = o.tipos ?? [];
  const estagios = estagiosDaEsteira(config, tipos);
  if (!estagios.length)
    throw new Error(tipos.length ? `a esteira não tem estágios do tipo ${tipos.join(', ')}` : 'a esteira não tem estágios (configure em .aikit/config.json)');
  // duas execuções no mesmo segundo (partida e verificar de um loop rápido) não podem dividir o registro
  const base = `${carimboLongo()}-${tipos.length ? tipos.join('-') : 'completa'}`;
  let id = base;
  for (let n = 2; fs.existsSync(path.join(pastaDeTestes(projeto), `${id}.json`)); n++) id = `${base}-${n}`;
  return {
    id,
    origem: o.origem ?? 'manual',
    tipos,
    inicio: new Date().toISOString(),
    branch: branchDoProjeto(projeto) || '–',
    commit: commitDoProjeto(projeto),
    quem: usuario(projeto.raiz),
    desfecho: 'executando',
    avisos: [],
    log: path.relative(projeto.raiz, path.join(pastaDeTestes(projeto), `${id}.log`)),
    estagios: estagios.map((e) => ({
      id: e.id,
      nome: e.nome,
      tipo: e.tipo,
      paralelo: e.paralelo,
      preparo: e.antes ? suite('antes', 'preparar ambiente', e.antes) : undefined,
      suites: e.suites.map((s) => suite(s.id, s.nome, s.comando, s.pasta, s.opcional)),
      encerramento: e.depois ? suite('depois', 'encerrar ambiente', e.depois, '.', true) : undefined,
    })),
  };
}

export async function executarEsteira(projeto: Projeto, config: ConfigAikit, o: OpcoesDaEsteira = {}, registro = novoRegistro(projeto, config, o)): Promise<RegistroDeTeste> {
  const r = registro;
  const arquivo = path.join(pastaDeTestes(projeto), `${r.id}.json`);
  const log = path.join(projeto.raiz, r.log);
  let timer: NodeJS.Timeout | undefined;
  const gravar = (agora = false) => {
    o.aoMudar?.(r);
    if (agora) {
      clearTimeout(timer);
      timer = undefined;
      gravarJson(arquivo, r);
    } else
      timer ??= setTimeout(() => {
        timer = undefined;
        gravarJson(arquivo, r);
      }, 250);
  };
  const escrever = (origem: string, texto: string) => {
    const linha = `[${hora(Date.now())}] [${origem}] ${texto}`;
    anexarLinha(log, linha);
    o.aoLog?.(linha);
  };
  escrever('esteira', `${r.tipos.length ? r.tipos.join(', ') : 'completa'} · ${r.branch} @ ${r.commit} · ${r.origem} · por ${r.quem}`);
  gravar(true);

  const rodar = async (estagio: EstagioExecutado, s: SuiteExecutada) => {
    const origem = `${estagio.nome} › ${s.nome}`;
    s.situacao = 'rodando';
    s.inicio = Date.now();
    gravar();
    escrever(origem, `$ ${s.comando}${s.pasta !== '.' ? `   (em ${s.pasta})` : ''}`);
    let resultado;
    try {
      resultado = await executarNoShell(s.comando, {
        cwd: path.join(projeto.raiz, s.pasta),
        env: { AIKIT_TIPO: estagio.tipo },
        sinal: o.sinal,
        timeoutMs: o.timeoutMs,
        aoLer: (linha) => {
          escrever(origem, linha);
          s.saida.push(linha);
          if (s.saida.length > MAX_SAIDA) s.saida.shift();
          if (linha.trim()) s.detalhe = umaLinha(linha, 60);
          if (AVISO.test(linha) && r.avisos.length < 20) r.avisos.push(`${origem}: ${umaLinha(linha, 140)}`);
          gravar();
        },
      });
    } catch (erro) {
      resultado = { codigo: 1, cauda: [mensagemDeErro(erro)], duracaoMs: 0, estourou: false, cancelado: false };
    }
    s.fim = Date.now();
    s.duracaoMs = s.fim - s.inicio;
    if (resultado.codigo === 0) {
      s.situacao = 'ok';
      s.detalhe = undefined;
    } else if (s.opcional && !resultado.cancelado) {
      s.situacao = 'aviso';
      s.detalhe = `falhou (código ${resultado.codigo}), opcional`;
      r.avisos.push(`${origem}: falhou (código ${resultado.codigo}), mas é opcional`);
    } else {
      s.situacao = 'falhou';
      s.detalhe = resultado.cancelado ? 'cancelada' : resultado.estourou ? 'passou do tempo' : `código ${resultado.codigo}`;
    }
    escrever(origem, `${s.situacao} em ${Math.round((s.duracaoMs ?? 0) / 100) / 10}s`);
    gravar();
    return s.situacao !== 'falhou';
  };

  let falhou: { estagio: EstagioExecutado; suite: SuiteExecutada } | undefined;
  for (const estagio of r.estagios) {
    if (falhou || o.sinal?.aborted) break;
    const preparado = !estagio.preparo || (await rodar(estagio, estagio.preparo));
    if (!preparado) falhou = { estagio, suite: estagio.preparo! };
    else if (estagio.paralelo) {
      const oks = await Promise.all(estagio.suites.map((s) => rodar(estagio, s)));
      const i = oks.indexOf(false);
      if (i >= 0) falhou = { estagio, suite: estagio.suites[i] };
    } else
      for (const s of estagio.suites) {
        if (!(await rodar(estagio, s))) {
          falhou = { estagio, suite: s };
          break;
        }
      }
    // o encerramento roda sempre que o preparo rodou, mesmo com falha
    if (estagio.encerramento && estagio.preparo?.situacao !== 'pendente') await rodar(estagio, estagio.encerramento);
  }
  for (const e of r.estagios) for (const s of passosDoEstagio(e)) if (s.situacao === 'pendente') s.situacao = 'pulado';
  r.fim = new Date().toISOString();
  if (o.sinal?.aborted) {
    r.desfecho = 'cancelado';
    r.mensagem = 'cancelada por uma pessoa';
  } else if (falhou) {
    r.desfecho = 'falha';
    const ultima = [...falhou.suite.saida].reverse().find((l) => l.trim());
    r.mensagem = `${falhou.estagio.nome} › ${falhou.suite.nome} falhou (${falhou.suite.detalhe})${ultima ? `: ${umaLinha(ultima, 120)}` : ''}`;
    r.falha = {
      estagio: falhou.estagio.nome,
      suite: falhou.suite.nome,
      comando: falhou.suite.comando,
      pasta: falhou.suite.pasta,
      cauda: [...falhou.suite.saida],
    };
  } else r.desfecho = r.avisos.length ? 'avisos' : 'sucesso';
  escrever('esteira', `desfecho: ${r.desfecho}${r.mensagem ? ` · ${r.mensagem}` : ''}`);
  gravar(true);
  return r;
}
