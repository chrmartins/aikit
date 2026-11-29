/**
 * Avaliação do próprio aikit: roda cenários de referência (projetos pequenos
 * com specs e testes de aceite escondidos) numa pasta temporária, com o agente
 * e o modelo escolhidos, e mede o resultado: sucesso, custo, tempo, sessões,
 * recuperações e correções.
 *
 * Os testes de aceite ficam fora do alcance do agente: só são copiados para o
 * projeto (em `.aikit-aceite/`) depois que o loop termina.
 *
 * Cada relatório guarda a versão do aikit e uma impressão digital dos prompts,
 * para comparar o efeito de uma mudança nos prompts ou no motor.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AGENTES, type IdAgente } from '../agentes/agentes.js';
import { ajustarGarantias, aprovar, definirOrcamento, type Garantias } from '../loops/controle.js';
import { criarDeSpecs, etapas, lerLoop, type PlanoNovo } from '../loops/loops.js';
import { planejarLoop } from '../loops/planejador.js';
import type { Orcamento } from '../loops/tipos.js';
import { executarVigia } from '../loops/vigia.js';
import { abrirProjeto, PASTA_AIKIT, type Projeto, VERSAO } from '../projeto.js';
import { gravarJson, gravarTexto, lerJson } from '../util/arquivos.js';
import { carimboLongo, duracao, mensagemDeErro, usd } from '../util/formato.js';
import { executarNoShell } from '../util/processo.js';

export interface Cenario {
  /** Nome da pasta. */
  id: string;
  titulo: string;
  descricao: string;
  origem: 'specs' | 'objetivo';
  objetivo?: string;
  verificacoes?: PlanoNovo['verificacoes'];
  aceite: { rotulo: string; comando: string }[];
  orcamento?: Orcamento;
  garantias?: Garantias;
  /** De onde veio: os do aikit ou os do projeto (.aikit/cenarios/). */
  fonte: 'aikit' | 'projeto';
  pasta: string;
}

export interface ResultadoDoCenario {
  cenario: string;
  titulo: string;
  repeticao: number;
  inicio: string;
  duracaoMs: number;
  status: string;
  motivo?: string;
  entregues: number;
  total: number;
  aceite: { rotulo: string; ok: boolean; cauda: string[] }[];
  /** O loop terminou e todos os testes de aceite passaram. */
  sucesso: boolean;
  custo: number;
  tokens: number;
  premium: number;
  sessoes: number;
  turnos: number;
  recuperacoes: number;
  recuperacoesResolvidas: number;
  correcoes: number;
  /** Passos que terminaram com aviso. */
  avisos: number;
  /** Pasta temporária (só quando mantida). */
  pasta?: string;
  erro?: string;
}

export interface ResumoDoCenario {
  cenario: string;
  titulo: string;
  execucoes: number;
  sucessos: number;
  taxaDeSucesso: number;
  custoMedio: number;
  duracaoMedia: number;
  sessoesMedias: number;
  recuperacoesMedias: number;
  correcoesMedias: number;
}

export interface Relatorio {
  id: string;
  inicio: string;
  fim: string;
  aikit: string;
  /** Impressão digital dos prompts (muda quando um prompt muda). */
  prompts: string;
  agente: IdAgente;
  modelo?: string;
  repeticoes: number;
  resultados: ResultadoDoCenario[];
  resumo: ResumoDoCenario[];
}

export const PASTA_DE_CENARIOS = path.join(PASTA_AIKIT, 'avaliacao', 'cenarios');
export const pastaDeRelatorios = (projeto: Projeto) => path.join(projeto.aikit, 'avaliacoes');

function lerCenario(pasta: string, fonte: Cenario['fonte']): Cenario | undefined {
  const c = lerJson<Omit<Cenario, 'id' | 'fonte' | 'pasta'>>(path.join(pasta, 'cenario.json'));
  if (!c) return undefined;
  return { ...c, aceite: c.aceite ?? [], origem: c.origem ?? 'specs', id: path.basename(pasta), fonte, pasta };
}

/** Os cenários do aikit e os do projeto (`.aikit/cenarios/<nome>/cenario.json`). */
export function listarCenarios(projeto?: Projeto): Cenario[] {
  const ler = (raiz: string, fonte: Cenario['fonte']) => {
    try {
      return fs
        .readdirSync(raiz, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => lerCenario(path.join(raiz, d.name), fonte))
        .filter((c): c is Cenario => !!c);
    } catch {
      return [];
    }
  };
  return [...ler(PASTA_DE_CENARIOS, 'aikit'), ...(projeto ? ler(path.join(projeto.aikit, 'cenarios'), 'projeto') : [])].sort((a, b) => a.id.localeCompare(b.id));
}

/** Impressão digital dos prompts: um hash curto do conteúdo de todos eles. */
export function impressaoDosPrompts(): string {
  const pasta = path.join(PASTA_AIKIT, 'core', 'src', 'loops', 'prompts');
  const hash = createHash('sha256');
  for (const arquivo of fs.readdirSync(pasta).sort()) hash.update(arquivo).update(fs.readFileSync(path.join(pasta, arquivo)));
  return hash.digest('hex').slice(0, 12);
}

/** O agente aponta para o agente falso dos testes (que não gasta nada). */
export const agenteFalso = (agente: IdAgente) => /agente-falso\.ts$/.test(process.env[AGENTES[agente].variavel] ?? '');

export interface OpcoesDaAvaliacao {
  agente: IdAgente;
  modelo?: string;
  /** Só estes cenários (sem valor: todos). */
  cenarios?: string[];
  repeticoes?: number;
  /** Não apaga as pastas temporárias (para inspecionar). */
  manter?: boolean;
  aoLog?: (texto: string) => void;
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString();

/** Roda um cenário uma vez, numa pasta temporária, e mede. */
export async function executarCenario(cenario: Cenario, o: OpcoesDaAvaliacao & { repeticao: number }): Promise<ResultadoDoCenario> {
  const raiz = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `aikit-avaliacao-${cenario.id}-`)));
  const inicio = Date.now();
  const base: ResultadoDoCenario = {
    cenario: cenario.id,
    titulo: cenario.titulo,
    repeticao: o.repeticao,
    inicio: new Date(inicio).toISOString(),
    duracaoMs: 0,
    status: 'erro',
    entregues: 0,
    total: 0,
    aceite: cenario.aceite.map((a) => ({ rotulo: a.rotulo, ok: false, cauda: [] })),
    sucesso: false,
    custo: 0,
    tokens: 0,
    premium: 0,
    sessoes: 0,
    turnos: 0,
    recuperacoes: 0,
    recuperacoesResolvidas: 0,
    correcoes: 0,
    avisos: 0,
  };
  try {
    const modelo = path.join(cenario.pasta, 'projeto');
    if (fs.existsSync(modelo)) fs.cpSync(modelo, raiz, { recursive: true });
    git(raiz, 'init', '-q', '-b', 'main');
    git(raiz, 'config', 'user.name', 'aikit avaliação');
    git(raiz, 'config', 'user.email', 'avaliacao@aikit.local');
    git(raiz, 'add', '-A');
    git(raiz, 'commit', '-q', '--allow-empty', '-m', 'ponto de partida do cenário');
    const projeto = abrirProjeto(raiz);
    const nome = 'avaliacao';
    const escolha = { agente: o.agente, modelo: o.modelo ?? '' };
    if (cenario.origem === 'objetivo') {
      await planejarLoop(projeto, nome, cenario.objetivo ?? cenario.descricao, { agente: o.agente, modelo: o.modelo });
      aprovar(projeto, nome);
    } else {
      criarDeSpecs(projeto, nome, path.join(cenario.pasta, 'specs'), cenario.verificacoes ? { verificacoes: cenario.verificacoes } : {}, escolha);
    }
    if (cenario.garantias) ajustarGarantias(projeto, nome, cenario.garantias);
    if (cenario.orcamento) definirOrcamento(projeto, nome, cenario.orcamento);
    o.aoLog?.(`  ${cenario.id} #${o.repeticao}: rodando o loop…`);
    base.status = await executarVigia(projeto, nome);

    // só agora os testes de aceite entram no projeto
    const aceite = path.join(cenario.pasta, 'aceite');
    if (fs.existsSync(aceite)) fs.cpSync(aceite, path.join(raiz, '.aikit-aceite'), { recursive: true });
    for (const [i, a] of cenario.aceite.entries()) {
      const r = await executarNoShell(a.comando, { cwd: raiz, timeoutMs: 10 * 60_000 });
      base.aceite[i] = { rotulo: a.rotulo, ok: r.codigo === 0, cauda: r.codigo === 0 ? [] : r.cauda.slice(-20) };
    }

    const loop = lerLoop(projeto, nome)!;
    const t = loop.totais;
    Object.assign(base, {
      motivo: loop.ultimaExecucao?.motivo,
      entregues: t.entregues,
      total: etapas(loop).length,
      custo: t.custo,
      tokens: t.tokens ?? 0,
      premium: t.premium ?? 0,
      sessoes: t.sessoes,
      turnos: t.turnos,
      recuperacoes: t.recuperacoes,
      recuperacoesResolvidas: t.recuperacoesResolvidas,
      correcoes: t.correcoes,
      avisos: etapas(loop).flatMap((e) => e.passos ?? []).filter((p) => p.situacao === 'aviso').length,
    });
    base.sucesso = base.status === 'concluido' && base.aceite.every((a) => a.ok);
  } catch (erro) {
    base.erro = mensagemDeErro(erro);
  } finally {
    base.duracaoMs = Date.now() - inicio;
    if (o.manter) base.pasta = raiz;
    else fs.rmSync(raiz, { recursive: true, force: true });
  }
  o.aoLog?.(`  ${cenario.id} #${o.repeticao}: ${base.sucesso ? '✔ sucesso' : `✖ ${base.erro ?? `${base.status}${base.aceite.some((a) => !a.ok) ? ', aceite falhou' : ''}`}`} · ${duracao(base.duracaoMs)} · ${usd(base.custo)}`);
  return base;
}

const media = (valores: number[]) => (valores.length ? valores.reduce((s, v) => s + v, 0) / valores.length : 0);

export function resumir(resultados: ResultadoDoCenario[]): ResumoDoCenario[] {
  const porCenario = new Map<string, ResultadoDoCenario[]>();
  for (const r of resultados) porCenario.set(r.cenario, [...(porCenario.get(r.cenario) ?? []), r]);
  return [...porCenario.entries()].map(([cenario, rs]) => ({
    cenario,
    titulo: rs[0].titulo,
    execucoes: rs.length,
    sucessos: rs.filter((r) => r.sucesso).length,
    taxaDeSucesso: rs.filter((r) => r.sucesso).length / rs.length,
    custoMedio: media(rs.map((r) => r.custo)),
    duracaoMedia: media(rs.map((r) => r.duracaoMs)),
    sessoesMedias: media(rs.map((r) => r.sessoes)),
    recuperacoesMedias: media(rs.map((r) => r.recuperacoes)),
    correcoesMedias: media(rs.map((r) => r.correcoes)),
  }));
}

/** Roda os cenários pedidos, grava o relatório (.json e .md) e devolve. */
export async function avaliar(projeto: Projeto, o: OpcoesDaAvaliacao): Promise<Relatorio> {
  const todos = listarCenarios(projeto);
  const escolhidos = o.cenarios?.length ? todos.filter((c) => o.cenarios!.includes(c.id)) : todos;
  const faltam = (o.cenarios ?? []).filter((id) => !todos.some((c) => c.id === id));
  if (faltam.length) throw new Error(`cenário desconhecido: ${faltam.join(', ')} (há ${todos.map((c) => c.id).join(', ')})`);
  if (!escolhidos.length) throw new Error('nenhum cenário para avaliar');
  const repeticoes = Math.max(1, o.repeticoes ?? 1);
  const inicio = new Date().toISOString();
  const resultados: ResultadoDoCenario[] = [];
  for (const c of escolhidos)
    for (let i = 1; i <= repeticoes; i++) resultados.push(await executarCenario(c, { ...o, repeticao: i }));
  const relatorio: Relatorio = {
    id: `${carimboLongo()}-${o.agente}${o.modelo ? `-${o.modelo.replace(/[^\w.-]+/g, '_')}` : ''}`,
    inicio,
    fim: new Date().toISOString(),
    aikit: VERSAO,
    prompts: impressaoDosPrompts(),
    agente: o.agente,
    modelo: o.modelo || undefined,
    repeticoes,
    resultados,
    resumo: resumir(resultados),
  };
  const pasta = pastaDeRelatorios(projeto);
  gravarJson(path.join(pasta, `${relatorio.id}.json`), relatorio);
  gravarTexto(path.join(pasta, `${relatorio.id}.md`), relatorioEmMarkdown(relatorio, anteriorComparavel(projeto, relatorio)));
  return relatorio;
}

export function listarRelatorios(projeto: Projeto): Relatorio[] {
  const pasta = pastaDeRelatorios(projeto);
  let arquivos: string[] = [];
  try {
    arquivos = fs.readdirSync(pasta).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  return arquivos
    .map((f) => lerJson<Relatorio>(path.join(pasta, f)))
    .filter((r): r is Relatorio => !!r?.resultados)
    .sort((a, b) => b.inicio.localeCompare(a.inicio));
}

/** O relatório anterior com o mesmo agente e modelo (para comparar). */
export function anteriorComparavel(projeto: Projeto, r: Relatorio): Relatorio | undefined {
  return listarRelatorios(projeto).find((x) => x.id !== r.id && x.inicio < r.inicio && x.agente === r.agente && (x.modelo ?? '') === (r.modelo ?? ''));
}

export interface Comparacao {
  cenario: string;
  taxaDeSucesso: [number, number];
  custoMedio: [number, number];
  duracaoMedia: [number, number];
  recuperacoesMedias: [number, number];
}

/** Por cenário presente nos dois: antes e depois. */
export function comparar(antes: Relatorio, depois: Relatorio): Comparacao[] {
  return depois.resumo
    .map((d) => {
      const a = antes.resumo.find((x) => x.cenario === d.cenario);
      if (!a) return undefined;
      return {
        cenario: d.cenario,
        taxaDeSucesso: [a.taxaDeSucesso, d.taxaDeSucesso] as [number, number],
        custoMedio: [a.custoMedio, d.custoMedio] as [number, number],
        duracaoMedia: [a.duracaoMedia, d.duracaoMedia] as [number, number],
        recuperacoesMedias: [a.recuperacoesMedias, d.recuperacoesMedias] as [number, number],
      };
    })
    .filter((x): x is Comparacao => !!x);
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function relatorioEmMarkdown(r: Relatorio, anterior?: Relatorio): string {
  const linhas = [
    `# Avaliação do aikit · ${r.inicio.slice(0, 16).replace('T', ' ')}`,
    '',
    `aikit ${r.aikit} · prompts \`${r.prompts}\` · agente ${AGENTES[r.agente].nome}${r.modelo ? ` · modelo ${r.modelo}` : ''} · ${r.repeticoes} repetição(ões)`,
    '',
    '| cenário | sucesso | custo médio | tempo médio | sessões | recuperações | correções |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...r.resumo.map(
      (s) =>
        `| ${s.titulo} | ${s.sucessos}/${s.execucoes} (${pct(s.taxaDeSucesso)}) | ${usd(s.custoMedio)} | ${duracao(s.duracaoMedia)} | ${s.sessoesMedias.toFixed(1)} | ${s.recuperacoesMedias.toFixed(1)} | ${s.correcoesMedias.toFixed(1)} |`,
    ),
  ];
  if (anterior) {
    const c = comparar(anterior, r);
    if (c.length) {
      linhas.push('', `## Comparado com ${anterior.id} (prompts \`${anterior.prompts}\`${anterior.prompts === r.prompts ? ', os mesmos' : ''})`, '');
      linhas.push('| cenário | sucesso | custo médio | tempo médio | recuperações |', '| --- | --- | --- | --- | --- |');
      for (const x of c)
        linhas.push(
          `| ${x.cenario} | ${pct(x.taxaDeSucesso[0])} → ${pct(x.taxaDeSucesso[1])} | ${usd(x.custoMedio[0])} → ${usd(x.custoMedio[1])} | ${duracao(x.duracaoMedia[0])} → ${duracao(x.duracaoMedia[1])} | ${x.recuperacoesMedias[0].toFixed(1)} → ${x.recuperacoesMedias[1].toFixed(1)} |`,
        );
    }
  }
  const falhas = r.resultados.filter((x) => !x.sucesso);
  if (falhas.length) {
    linhas.push('', '## O que falhou', '');
    for (const f of falhas)
      linhas.push(`- **${f.titulo} #${f.repeticao}**: ${f.erro ?? f.motivo ?? f.status}${f.aceite.filter((a) => !a.ok).map((a) => ` · aceite "${a.rotulo}" falhou`).join('')}`);
  }
  return `${linhas.join('\n')}\n`;
}
