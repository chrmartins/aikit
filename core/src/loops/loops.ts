/**
 * A pasta de um loop: caminhos, leitura e gravação do loop.json, status
 * efetivo, o plano.md exportado e a criação (de um plano ou de specs prontas).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IdAgente } from '../agentes/agentes.js';
import { agentePadrao, modeloPreferido } from '../agentes/preferencias.js';
import { estagiosDaEsteira, lerConfig, type TipoDeTeste } from '../config.js';
import { garantirAikit, type Projeto } from '../projeto.js';
import { gravarJson, gravarTexto, lerJson, lerJsonl, lerTexto } from '../util/arquivos.js';
import { kebab } from '../util/formato.js';
import { processoVivo } from '../util/processo.js';
import {
  type Agora,
  type ConfigLoop,
  type Controle,
  type Etapa,
  type Evento,
  FORMATO,
  type Fase,
  LIMITES_PADRAO,
  QUALIDADE_PADRAO,
  type Limites,
  type Loop,
  type StatusLoop,
  totaisZerados,
} from './tipos.js';

export interface CaminhosDoLoop {
  raiz: string;
  pasta: string;
  json: string;
  plano: string;
  specs: string;
  arquivo: string;
  execucao: string;
  pid: string;
  agora: string;
  eventos: string;
  controle: string;
  sessoes: string;
  verificacoes: string;
}

export function caminhos(projeto: Projeto, nome: string): CaminhosDoLoop {
  const pasta = path.join(projeto.aikit, 'loops', nome);
  const execucao = path.join(pasta, '.execucao');
  return {
    raiz: projeto.raiz,
    pasta,
    json: path.join(pasta, 'loop.json'),
    plano: path.join(pasta, 'plano.md'),
    specs: path.join(pasta, 'specs'),
    arquivo: path.join(pasta, 'specs', 'arquivo'),
    execucao,
    pid: path.join(execucao, 'vigia.pid'),
    agora: path.join(execucao, 'agora.json'),
    eventos: path.join(execucao, 'eventos.jsonl'),
    controle: path.join(execucao, 'controle.json'),
    sessoes: path.join(execucao, 'sessoes'),
    verificacoes: path.join(execucao, 'verificacoes'),
  };
}

export const NOME_VALIDO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const limites = (config: ConfigLoop): Limites => ({ ...LIMITES_PADRAO, ...config.limites });

export const etapas = (loop: Loop): Etapa[] => loop.fases.flatMap((f) => f.etapas);
export const etapa = (loop: Loop, numero: number) => etapas(loop).find((e) => e.numero === numero);
export const faseDe = (loop: Loop, numero: number) => loop.fases.find((f) => f.etapas.some((e) => e.numero === numero));
export const proximaEtapa = (loop: Loop) => etapas(loop).find((e) => e.status !== 'entregue');
export const entregues = (loop: Loop) => etapas(loop).filter((e) => e.status === 'entregue').length;

export const pastaDaSpec = (c: CaminhosDoLoop, e: Etapa) => path.join(c.specs, e.spec);
export const pastaArquivada = (c: CaminhosDoLoop, e: Etapa) => path.join(c.arquivo, e.spec);

export function lerLoop(projeto: Projeto, nome: string): Loop | undefined {
  const loop = lerJson<Loop>(caminhos(projeto, nome).json);
  if (!loop || typeof loop !== 'object' || !Array.isArray(loop.fases)) return undefined;
  loop.totais = { ...totaisZerados(), ...loop.totais };
  loop.config.limites ??= {};
  loop.config.verificacoes ??= [];
  loop.config.escopo ??= [];
  return loop;
}

/** Grava o loop.json e reexporta o plano.md. */
export function gravarLoop(projeto: Projeto, loop: Loop) {
  const c = caminhos(projeto, loop.nome);
  gravarJson(c.json, loop);
  gravarTexto(c.plano, planoEmMarkdown(loop));
}

export function lerPid(c: CaminhosDoLoop): number | undefined {
  const pid = Number(lerTexto(c.pid)?.trim());
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

export const vigiaVivo = (c: CaminhosDoLoop) => processoVivo(lerPid(c));

/** `executando` sem vigia vivo vale como `interrompido` (o computador desligou, o processo morreu). */
export function statusEfetivo(projeto: Projeto, loop: Loop): StatusLoop {
  if (loop.status === 'executando' && !vigiaVivo(caminhos(projeto, loop.nome))) return 'interrompido';
  return loop.status;
}

export const lerAgora = (c: CaminhosDoLoop) => lerJson<Agora>(c.agora);
export const lerEventos = (c: CaminhosDoLoop, ultimas?: number) => lerJsonl<Evento>(c.eventos, ultimas);
export const lerControle = (c: CaminhosDoLoop): Controle => lerJson<Controle>(c.controle) ?? { pausar: false, parar: false };
export const gravarControle = (c: CaminhosDoLoop, controle: Controle) => gravarJson(c.controle, { ...controle, em: Date.now() });

export function listarLoops(projeto: Projeto): Loop[] {
  const pasta = path.join(projeto.aikit, 'loops');
  let nomes: string[] = [];
  try {
    nomes = fs.readdirSync(pasta, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  } catch {
    return [];
  }
  return nomes.map((nome) => lerLoop(projeto, nome)).filter((l): l is Loop => !!l);
}

const ORDEM: StatusLoop[] = ['aguardando', 'executando', 'pausado', 'falhou', 'interrompido', 'pendente', 'rascunho', 'concluido'];

/** Executando e aguardando primeiro, concluídos por último. */
export function ordenarPorStatus(projeto: Projeto, loops: Loop[]): Loop[] {
  return [...loops].sort(
    (a, b) =>
      ORDEM.indexOf(statusEfetivo(projeto, a)) - ORDEM.indexOf(statusEfetivo(projeto, b)) ||
      (b.ultimaExecucao?.inicio ?? b.criadoEm).localeCompare(a.ultimaExecucao?.inicio ?? a.criadoEm),
  );
}

// ─── plano.md ────────────────────────────────────────────────────────────────

export function planoEmMarkdown(loop: Loop): string {
  const linhas = [`# ${loop.titulo}`, '', `Loop \`${loop.nome}\` · gerado pelo aikit a partir do \`loop.json\` (não edite à mão).`, ''];
  if (loop.objetivo) linhas.push('## Objetivo', '', loop.objetivo.trim(), '');
  if (loop.config.regras.trim()) linhas.push('## Regras', '', loop.config.regras.trim(), '');
  loop.fases.forEach((fase, i) => {
    linhas.push(`## Fase ${i + 1} · ${fase.nome}`, '');
    for (const e of fase.etapas) {
      const marca = e.status === 'entregue' ? `✔ ${e.commit ?? ''}`.trim() : '·';
      linhas.push(
        `${e.numero}. **${e.titulo}** · \`${e.spec}\`${e.specPronta ? ' · spec pronta' : ''} · ${marca} — ${e.descricao.replace(/\s+/g, ' ').trim()}`,
      );
    }
    linhas.push('');
  });
  if (loop.config.foraDoEscopo.trim()) linhas.push('## Fora do escopo', '', loop.config.foraDoEscopo.trim(), '');
  const v = loop.config.verificacoes;
  linhas.push('## Verificações', '', ...(v.length ? v.map((x) => `- ${x.rotulo}: \`${x.comando}\` (em \`${x.pasta}\`)`) : ['- nenhuma']), '');
  return linhas.join('\n');
}

// ─── criação ─────────────────────────────────────────────────────────────────

export interface PlanoNovo {
  titulo: string;
  regras?: string;
  foraDoEscopo?: string;
  escopo?: string[];
  prefixoCommit?: string;
  verificacoes?: { rotulo: string; comando: string; pasta?: string; esteira?: TipoDeTeste[] }[];
  fases: { nome: string; etapas: { titulo: string; assunto?: string; descricao?: string; conteudo?: string }[] }[];
}

const dois = (n: number) => String(n).padStart(2, '0');

/** Monta o Loop a partir de um plano (do planejador ou das specs prontas). */
export function montarLoop(nome: string, plano: PlanoNovo, origem: Loop['origem'], objetivo?: string): Loop {
  let numero = 0;
  const fases: Fase[] = plano.fases
    .filter((f) => f.etapas.length)
    .map((f) => ({
      nome: f.nome,
      etapas: f.etapas.map((e) => {
        numero++;
        const assunto = kebab(e.assunto || e.titulo).split('-').slice(0, 5).join('-') || `etapa-${numero}`;
        return {
          numero,
          titulo: e.titulo,
          assunto,
          descricao: e.descricao ?? '',
          spec: `${dois(numero)}-${assunto}`,
          specPronta: origem === 'specs',
          status: 'pendente' as const,
        };
      }),
    }));
  const usados = new Set<string>();
  return {
    formato: FORMATO,
    nome,
    titulo: plano.titulo || nome,
    criadoEm: new Date().toISOString(),
    status: origem === 'specs' ? 'pendente' : 'rascunho',
    origem,
    objetivo,
    config: {
      escopo: plano.escopo ?? [],
      prefixoCommit: plano.prefixoCommit || `feat(${nome})`,
      verificacoes: (plano.verificacoes ?? []).map((v, i) => {
        let id = kebab(v.rotulo) || `verificacao-${i + 1}`;
        while (usados.has(id)) id += `-${i + 1}`;
        usados.add(id);
        return v.esteira?.length
          ? { id, rotulo: v.rotulo, comando: `aikit testes --tipos=${v.esteira.join(',')}`, pasta: '.', esteira: v.esteira }
          : { id, rotulo: v.rotulo, comando: v.comando, pasta: v.pasta || '.' };
      }),
      regras: plano.regras ?? '',
      foraDoEscopo: plano.foraDoEscopo ?? '',
      antecipar: true,
      limites: {},
      // loops novos: garantias de qualidade ligadas e branch própria
      qualidade: { ...QUALIDADE_PADRAO },
      branch: `aikit/${nome}`,
      // o loop para no fim de cada fase para uma pessoa aprovar (desliga com --aprovar-fases=nao)
      aprovarFases: true,
    },
    fases,
    iteracao: null,
    totais: totaisZerados(),
  };
}

export function criarLoop(projeto: Projeto, loop: Loop, conteudos?: Map<number, string>) {
  garantirAikit(projeto);
  const c = caminhos(projeto, loop.nome);
  if (fs.existsSync(c.json)) throw new Error(`já existe um loop chamado "${loop.nome}"`);
  fs.mkdirSync(c.specs, { recursive: true });
  for (const e of etapas(loop)) {
    const conteudo = conteudos?.get(e.numero);
    if (conteudo === undefined) continue;
    const pasta = pastaDaSpec(c, e);
    fs.mkdirSync(pasta, { recursive: true });
    fs.writeFileSync(path.join(pasta, 'proposta.md'), conteudo);
    const checklist = conteudo.split('\n').filter((l) => /^\s*[-*] \[( |x|X)\] /.test(l));
    if (checklist.length) fs.writeFileSync(path.join(pasta, 'tarefas.md'), `# Tarefas · ${e.titulo}\n\n${checklist.join('\n')}\n`);
  }
  gravarLoop(projeto, loop);
}

/** Primeiro título `# ` do markdown. */
const tituloDoMarkdown = (texto: string) => /^#\s+(.+)$/m.exec(texto)?.[1]?.trim();

const ehMarkdown = (nome: string) => /\.md$/i.test(nome);
const ARQUIVOS_DE_SPEC = ['proposta.md', 'spec.md', 'README.md', 'proposal.md'];

/**
 * Lê uma pasta de specs prontas. Cada `.md` (ou subpasta com proposta.md,
 * spec.md ou README.md) é uma etapa, em ordem alfabética. Se a pasta só tiver
 * subpastas que por sua vez têm specs, cada subpasta é uma fase.
 */
export function lerSpecsProntas(pasta: string): { plano: PlanoNovo; conteudos: string[] } {
  const ordenar = (a: fs.Dirent, b: fs.Dirent) => a.name.localeCompare(b.name, 'pt-BR', { numeric: true });
  const entradas = (dir: string) => fs.readdirSync(dir, { withFileTypes: true }).filter((d) => !d.name.startsWith('.')).sort(ordenar);

  const specDe = (dir: string, d: fs.Dirent): { titulo: string; conteudo: string; assunto: string } | undefined => {
    const completo = path.join(dir, d.name);
    if (d.isFile() && ehMarkdown(d.name)) {
      const conteudo = fs.readFileSync(completo, 'utf8');
      const base = d.name.replace(/\.md$/i, '').replace(/^\d+[-_. ]*/, '');
      return { titulo: tituloDoMarkdown(conteudo) ?? base, conteudo, assunto: kebab(base) };
    }
    if (d.isDirectory()) {
      const arquivo = ARQUIVOS_DE_SPEC.find((n) => fs.existsSync(path.join(completo, n)));
      if (!arquivo) return undefined;
      let conteudo = fs.readFileSync(path.join(completo, arquivo), 'utf8');
      const tarefas = path.join(completo, 'tarefas.md');
      const tasks = path.join(completo, 'tasks.md');
      const lista = fs.existsSync(tarefas) ? tarefas : fs.existsSync(tasks) ? tasks : undefined;
      if (lista) conteudo += `\n\n## Tarefas\n\n${fs.readFileSync(lista, 'utf8')}`;
      const base = d.name.replace(/^\d+[-_. ]*/, '');
      return { titulo: tituloDoMarkdown(conteudo) ?? base, conteudo, assunto: kebab(base) };
    }
    return undefined;
  };

  const raiz = entradas(pasta);
  const diretas = raiz.map((d) => specDe(pasta, d)).filter((s): s is NonNullable<typeof s> => !!s);
  const subpastas = raiz.filter((d) => d.isDirectory() && !ARQUIVOS_DE_SPEC.some((n) => fs.existsSync(path.join(pasta, d.name, n))));
  const fases: { nome: string; specs: NonNullable<ReturnType<typeof specDe>>[] }[] = [];
  if (diretas.length) fases.push({ nome: 'Especificações', specs: diretas });
  for (const sub of subpastas) {
    const dir = path.join(pasta, sub.name);
    const specs = entradas(dir)
      .map((d) => specDe(dir, d))
      .filter((s): s is NonNullable<typeof s> => !!s);
    if (specs.length) fases.push({ nome: sub.name.replace(/^\d+[-_. ]*/, '').replace(/[-_]/g, ' '), specs });
  }
  if (!fases.length) throw new Error(`nenhuma spec (.md) encontrada em ${pasta}`);
  const conteudos = fases.flatMap((f) => f.specs.map((s) => s.conteudo));
  return {
    plano: {
      titulo: path.basename(path.resolve(pasta)),
      fases: fases.map((f) => ({
        nome: f.nome.charAt(0).toUpperCase() + f.nome.slice(1),
        etapas: f.specs.map((s) => ({ titulo: s.titulo, assunto: s.assunto, descricao: `Spec pronta: ${s.titulo}.` })),
      })),
    },
    conteudos,
  };
}

/** Com esteira configurada, os loops verificam cada etapa com os testes rápidos (unitários e funcionais). */
export function verificacoesPadrao(projeto: Projeto): NonNullable<PlanoNovo['verificacoes']> {
  const tipos = [...new Set(estagiosDaEsteira(lerConfig(projeto), ['unitario', 'funcional']).map((e) => e.tipo))];
  return tipos.length ? [{ rotulo: 'Testes', comando: '', esteira: tipos }] : [];
}

export function criarDeSpecs(
  projeto: Projeto,
  nome: string,
  pasta: string,
  extras: Partial<PlanoNovo> = {},
  escolha: { agente?: IdAgente; modelo?: string } = {},
): Loop {
  const { plano, conteudos } = lerSpecsProntas(pasta);
  const loop = montarLoop(nome, { verificacoes: verificacoesPadrao(projeto), ...plano, ...extras, fases: plano.fases }, 'specs');
  // sem escolha, o agente e o modelo preferidos desta máquina
  loop.config.agente = escolha.agente ?? agentePadrao();
  const modelo = escolha.modelo ?? modeloPreferido(loop.config.agente);
  if (modelo) loop.config.modelo = modelo;
  criarLoop(projeto, loop, new Map(conteudos.map((c, i) => [i + 1, c])));
  return loop;
}

export function apagarLoop(projeto: Projeto, nome: string) {
  fs.rmSync(caminhos(projeto, nome).pasta, { recursive: true, force: true });
}
