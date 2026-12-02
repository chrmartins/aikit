/**
 * Os passos fixos de uma iteração (as arestas do grafo de cada etapa). Cada
 * passo declara o que faz e, quando dá para conferir de fora, a pós-condição
 * que decide se uma recuperação resolveu a falha.
 */
import fs from 'node:fs';
import path from 'node:path';
import { curto, desfazerPreparo, finalizarCommit, prepararCommit, SegredoNoCommit } from '../util/git.js';
import { emCadaRepositorio, noProjeto } from '../repositorios.js';
import { umaLinha } from '../util/formato.js';
import { respostaEstruturada } from '../agentes/sessao.js';
import {
  claude,
  type Contexto,
  FalhaDoPasso,
  PrecisaPessoa,
  pasta,
  pastaDoLoopRelativa,
  relativo,
  salvar,
  valoresBase,
} from './contexto.js';
import { etapas, pastaArquivada, pastaDaSpec } from './loops.js';
import { ESQUEMA_PROPOSTA, ESQUEMA_REVISAO, montarPrompt, textoDasVerificacoes, textoDoEscopo } from './prompts.js';
import { conferirEntrega, conferirEvidencias, criteriosDaSpec, type Evidencia, qualidadeDe, temCriterios, textoDaConferencia, textoDasEvidencias } from './qualidade.js';
import { lerTarefas, progresso } from './tarefas.js';
import type { IdPasso, Situacao } from './tipos.js';
import { rodarVerificacoes, verificarComCorrecoes } from './verificacoes.js';

export interface ResultadoDoPasso {
  situacao?: Extract<Situacao, 'ok' | 'aviso' | 'pulado'>;
  detalhe?: string;
  /** Os commits feitos: `abc1234`, ou `api@abc1234 web@def5678` numa pasta com vários repositórios. */
  commits?: string;
}

export interface DefinicaoDoPasso {
  executar(ctx: Contexto): Promise<ResultadoDoPasso>;
  /** Texto da checagem, para o prompt de recuperação. */
  sucesso(ctx: Contexto): string;
  /** Sem pós-condição, uma recuperação é seguida de uma nova execução do passo. */
  posCondicao?(ctx: Contexto): Promise<boolean>;
}

const TRAILER = (ctx: Contexto) => `\n\nLoop: ${ctx.loop.nome}`;

/**
 * Commita os caminhos em cada repositório que eles alcançam (um só num projeto
 * comum). Todos são preparados e conferidos (segredos) antes do primeiro commit:
 * ou todos commitam, ou nenhum.
 */
function commit(ctx: Contexto, mensagem: string, caminhos: string[]): ResultadoDoPasso {
  if (!ctx.projeto.git) return { situacao: 'pulado', detalhe: 'a pasta não é um repositório git' };
  ctx.monitor.log('comando', `git commit -- ${caminhos.join(' ')}`);
  const alvos = emCadaRepositorio(ctx.projeto, caminhos, [], (repo, c) => ({ repo, caminhos: c.length ? c : ['.'], preparados: [] as string[] })).map((x) => x.valor);
  try {
    for (const alvo of alvos) {
      try {
        alvo.preparados = prepararCommit(alvo.repo.raiz, alvo.caminhos);
      } catch (erro) {
        if (erro instanceof SegredoNoCommit && alvo.repo.pasta !== '.') erro.achados.splice(0, erro.achados.length, ...erro.achados.map((a) => noProjeto(alvo.repo.pasta, a)));
        throw erro;
      }
    }
  } catch (erro) {
    for (const alvo of alvos) desfazerPreparo(alvo.repo.raiz, alvo.caminhos);
    if (!(erro instanceof SegredoNoCommit)) throw erro;
    for (const a of erro.achados) ctx.monitor.log('erro', `segredo: ${a}`);
    throw new PrecisaPessoa(
      `possível segredo no commit: ${erro.achados.slice(0, 5).join('; ')}`,
      'tire o segredo do código (use variáveis de ambiente; o .env fica fora do git) ou adicione o arquivo ao .gitignore, e continue o loop',
    );
  }
  const feitos: { pasta: string; hash: string; arquivos: number }[] = [];
  for (const alvo of alvos.filter((a) => a.preparados.length)) {
    const r = finalizarCommit(alvo.repo.raiz, mensagem + TRAILER(ctx), alvo.caminhos, alvo.preparados);
    ctx.loop.totais.commits++;
    const onde = alvo.repo.pasta === '.' ? '' : `${alvo.repo.pasta}@`;
    ctx.monitor.log('ok', `${onde}${curto(r.hash)} · ${r.arquivos.length} arquivo(s) · ${umaLinha(mensagem, 70)}`);
    for (const arquivo of r.arquivos.slice(0, 30)) ctx.monitor.log('saida', `  ${noProjeto(alvo.repo.pasta, arquivo)}`);
    feitos.push({ pasta: alvo.repo.pasta, hash: curto(r.hash), arquivos: r.arquivos.length });
  }
  if (!feitos.length) return { situacao: 'pulado', detalhe: alvos.length ? 'nada para commitar' : 'nenhum repositório recebe estes caminhos' };
  const commits = feitos.map((f) => (f.pasta === '.' ? f.hash : `${f.pasta}@${f.hash}`)).join(' ');
  return { detalhe: `${commits} · ${feitos.reduce((s, f) => s + f.arquivos, 0)} arquivo(s)`, commits };
}

/**
 * A frase do commit de entrega. Se o agente descreveu a proposta ("propõe a spec
 * da etapa 3…") em vez da mudança, vale o título da etapa.
 */
export function tituloDeEntrega(sugerido: string | undefined, tituloDaEtapa: string): string {
  const limpo = umaLinha(sugerido ?? '', 90)
    .replace(/^(feat|fix|docs|chore|refactor)(\([^)]*\))?:\s*/i, '')
    .replace(/\.$/, '')
    .trim();
  const descreveAProposta = /^(prop[oõ]e|propor|proposta|escreve a spec|cria a spec|spec\b)|\bspec da etapa\b|\bproposta da etapa\b/i.test(limpo);
  const texto = !limpo || descreveAProposta ? tituloDaEtapa : limpo;
  return texto.charAt(0).toLowerCase() + texto.slice(1);
}

const temSpec = (dir: string) => fs.existsSync(path.join(dir, 'proposta.md')) && lerTarefas(dir).length > 0;

const propor: DefinicaoDoPasso = {
  async executar(ctx) {
    const dir = pasta(ctx);
    const tarefasExistem = lerTarefas(dir).length > 0;
    if (ctx.etapa.specPronta && tarefasExistem) {
      ctx.iteracao.titulo ??= ctx.etapa.titulo.toLowerCase();
      return { detalhe: `spec pronta · ${lerTarefas(dir).length} tarefas` };
    }
    const tipo = ctx.etapa.specPronta ? 'tarefas' : 'propor';
    if (!ctx.etapa.specPronta && fs.existsSync(dir)) ctx.monitor.log('info', 'a spec já existe (proposta antecipada ou execução anterior): revisando');
    fs.mkdirSync(dir, { recursive: true });
    const fim = await claude(ctx, `${tipo}-${String(ctx.etapa.numero).padStart(2, '0')}`, tipo, montarPrompt(tipo, valoresBase(ctx)), {
      esquema: ESQUEMA_PROPOSTA,
    });
    const resposta = respostaEstruturada<{ titulo?: string; comparacao?: string }>(fim.resultado);
    ctx.iteracao.titulo = tituloDeEntrega(resposta?.titulo, ctx.etapa.titulo);
    ctx.iteracao.comparacao = resposta?.comparacao;
    if (!temSpec(dir)) throw new FalhaDoPasso(`a sessão terminou sem criar proposta.md e tarefas.md em ${relativo(ctx, dir)}`);
    if (qualidadeDe(ctx)?.criterios && !temCriterios(dir))
      throw new FalhaDoPasso(`a spec em ${relativo(ctx, dir)} não tem a seção "## Critérios de aceite" (dado / quando / então)`);
    return { detalhe: `${lerTarefas(dir).length} tarefas` };
  },
  sucesso: (ctx) =>
    `a pasta \`${relativo(ctx, pasta(ctx))}\` tem \`proposta.md\` e um \`tarefas.md\` com ao menos uma tarefa \`- [ ]\`${qualidadeDe(ctx)?.criterios ? ', e a seção `## Critérios de aceite`' : ''}`,
  posCondicao: async (ctx) => temSpec(pasta(ctx)) && (!qualidadeDe(ctx)?.criterios || temCriterios(pasta(ctx))),
};

const verificacoesPassam = async (ctx: Contexto) => !(await rodarVerificacoes(ctx, 'pós-condição', true));

const partida: DefinicaoDoPasso = {
  executar: (ctx) => verificarComCorrecoes(ctx, 'partida'),
  sucesso: () => 'todas as verificações do loop passam',
  posCondicao: verificacoesPassam,
};

/**
 * O que é do loop e vai nos commits: a pasta do loop e o .aikit/.gitignore (que
 * mantém a execução e os registros da esteira fora do git).
 */
function caminhosDoLoop(ctx: Contexto): string[] {
  const ignore = path.join(ctx.projeto.aikit, '.gitignore');
  return [pastaDoLoopRelativa(ctx), ...(fs.existsSync(ignore) ? [relativo(ctx, ignore)] : [])];
}

const commitProposta: DefinicaoDoPasso = {
  executar: async (ctx) =>
    commit(ctx, `docs(${ctx.loop.nome}): proposta da etapa ${ctx.etapa.numero} · ${ctx.etapa.titulo}`, caminhosDoLoop(ctx)),
  sucesso: () => 'a proposta foi commitada',
};

/** Escreve a spec da próxima etapa em paralelo ao apply desta. */
function antecipar(ctx: Contexto) {
  if (!ctx.loop.config.antecipar || ctx.paralelo) return;
  const todas = etapas(ctx.loop);
  const proxima = todas.find((e) => e.numero === ctx.etapa.numero + 1);
  if (!proxima || proxima.specPronta || proxima.status === 'entregue') return;
  const dir = pastaDaSpec(ctx.c, proxima);
  if (fs.existsSync(dir)) return;
  const fase = ctx.loop.fases.find((f) => f.etapas.includes(proxima)) ?? ctx.fase;
  // com aprovação por fase, a próxima fase só começa (nem a proposta) depois da revisão
  if (ctx.loop.config.aprovarFases && fase !== ctx.fase) return;
  ctx.monitor.atualizar({ paralelo: `proposta antecipada da etapa ${proxima.numero}` });
  ctx.monitor.log('info', `proposta antecipada da etapa ${proxima.numero} em paralelo`);
  fs.mkdirSync(dir, { recursive: true });
  ctx.paralelo = claude(
    ctx,
    `antecipar-${String(proxima.numero).padStart(2, '0')}`,
    'antecipar',
    montarPrompt('antecipar', { ...valoresBase(ctx, proxima, fase), ATUAL: ctx.etapa.numero }),
    { esquema: ESQUEMA_PROPOSTA, spec: dir, paralela: true },
  )
    .then(() => {
      if (!temSpec(dir)) throw new Error('a proposta antecipada terminou incompleta');
      ctx.monitor.log('ok', `proposta antecipada da etapa ${proxima.numero} pronta`);
    })
    .catch((erro: unknown) => {
      fs.rmSync(dir, { recursive: true, force: true });
      ctx.monitor.log('aviso', `proposta antecipada da etapa ${proxima.numero} descartada: ${String((erro as Error).message ?? erro)}`);
    })
    .finally(() => ctx.monitor.atualizar({ paralelo: undefined }));
}

const aplicar: DefinicaoDoPasso = {
  async executar(ctx) {
    const dir = pasta(ctx);
    const vivo = () => {
      const p = progresso(dir);
      ctx.monitor.atualizar({ tarefas: { feitas: p.feitas, total: p.total, atual: p.atual } });
      return p;
    };
    antecipar(ctx);
    let semProgresso = 0;
    let lote = 0;
    try {
      for (;;) {
        const antes = vivo();
        if (!antes.total) throw new FalhaDoPasso(`${relativo(ctx, dir)}/tarefas.md não tem tarefas`);
        if (!antes.abertas.length) break;
        lote++;
        const tarefas = antes.abertas.slice(0, ctx.limites.tarefasPorSessao);
        const timer = setInterval(vivo, 2000);
        try {
          await claude(
            ctx,
            `aplicar-${String(ctx.etapa.numero).padStart(2, '0')}-${lote}`,
            'aplicar',
            montarPrompt('aplicar', {
              ...valoresBase(ctx),
              LOTE: lote,
              TAREFAS: tarefas.map((t) => `- ${t.texto}${t.grupo ? `  (grupo "${t.grupo}")` : ''}`).join('\n'),
              VERIFICACOES: textoDasVerificacoes(ctx.loop, ctx.projeto.raiz),
              ESCOPO: textoDoEscopo(ctx.loop),
            }),
          );
        } finally {
          clearInterval(timer);
        }
        const depois = vivo();
        if (depois.feitas > antes.feitas) {
          semProgresso = 0;
          continue;
        }
        semProgresso++;
        ctx.monitor.aviso(`a sessão terminou sem marcar tarefas (${semProgresso} de ${ctx.limites.continuacoes} continuações)`);
        if (semProgresso > ctx.limites.continuacoes)
          throw new FalhaDoPasso(`${depois.total - depois.feitas} tarefa(s) continuam abertas depois de ${semProgresso} sessões sem progresso`);
      }
    } finally {
      if (ctx.paralelo) await ctx.paralelo;
      ctx.paralelo = undefined;
    }
    const p = progresso(dir);
    const conferencia = conferirEntrega(ctx);
    if (conferencia.problemas.length) throw new FalhaDoPasso(conferencia.problemas.join('; '), { cauda: conferencia.problemas });
    for (const a of conferencia.avisos) ctx.monitor.aviso(a);
    const testes = qualidadeDe(ctx) && ctx.projeto.git ? ` · ${conferencia.testesMudados.length} teste(s)` : '';
    return {
      situacao: conferencia.avisos.length ? 'aviso' : undefined,
      detalhe: `${p.feitas}/${p.total} tarefas · ${lote} sessão(ões)${testes}${conferencia.avisos.length ? ` · ${conferencia.avisos.join('; ')}` : ''}`,
    };
  },
  sucesso: (ctx) =>
    `todas as tarefas de \`${relativo(ctx, pasta(ctx))}/tarefas.md\` estão marcadas \`- [x]\`${
      qualidadeDe(ctx) ? ', algum arquivo do escopo mudou, nenhum arquivo de teste sumiu e nenhum teste foi desativado' : ''
    }`,
  posCondicao: async (ctx) => {
    const p = progresso(pasta(ctx));
    return p.total > 0 && p.feitas === p.total && !conferirEntrega(ctx).problemas.length;
  },
};

/**
 * Uma sessão nova, sem o contexto de quem implementou, compara a entrega com a
 * spec. O que faltar vira tarefas novas no tarefas.md, aplicadas e verificadas
 * aqui mesmo (até `limites.revisoes` rodadas).
 */
const revisar: DefinicaoDoPasso = {
  async executar(ctx) {
    if (!qualidadeDe(ctx)?.revisar) return { situacao: 'pulado', detalhe: 'revisão desligada neste loop' };
    const dir = pasta(ctx);
    let ajustes = 0;
    for (let rodada = 1; ; rodada++) {
      const conferencia = conferirEntrega(ctx);
      const fim = await claude(
        ctx,
        `revisar-${String(ctx.etapa.numero).padStart(2, '0')}-${rodada}`,
        'revisar',
        montarPrompt('revisar', {
          ...valoresBase(ctx),
          BASE: ctx.iteracao.commitInicial || '(sem git)',
          ARQUIVOS: conferencia.mudados.length ? conferencia.mudados.slice(0, 80).map((a) => `- ${a}`).join('\n') : '- (sem git: veja os arquivos da spec)',
          CONFERENCIA: textoDaConferencia(conferencia),
          ESCOPO: textoDoEscopo(ctx.loop),
          VERIFICACOES: textoDasVerificacoes(ctx.loop, ctx.projeto.raiz),
        }),
        { esquema: ESQUEMA_REVISAO },
      );
      const r = respostaEstruturada<{ aprovado?: boolean; resumo?: string; problemas?: string[]; tarefasNovas?: string[]; evidencias?: Evidencia[] }>(fim.resultado);
      if (!r) throw new FalhaDoPasso('a revisão terminou sem a resposta estruturada (aprovado, resumo, problemas, tarefasNovas, evidencias)');
      for (const problema of r.problemas ?? []) ctx.monitor.log('aviso', `revisão: ${umaLinha(problema, 200)}`);
      const novas = (r.tarefasNovas ?? []).map((t) => umaLinha(t, 200)).filter(Boolean);
      // cada critério precisa de um teste que o prove, conferido no disco (não basta o revisor aprovar)
      const criterios = criteriosDaSpec(dir);
      const provas = conferirEvidencias(ctx.projeto.raiz, criterios, Array.isArray(r.evidencias) ? r.evidencias : []);
      if (criterios.length) {
        fs.writeFileSync(path.join(dir, 'evidencias.md'), textoDasEvidencias(provas, rodada));
        for (const s of provas.semProva) {
          ctx.monitor.log('aviso', `revisão: ${s.criterio.id} sem prova (${umaLinha(s.motivo, 160)})`);
          if (!novas.some((t) => t.includes(s.criterio.id)))
            novas.push(umaLinha(`Teste do ${s.criterio.id}: escrever (ou corrigir) um teste que prove "${s.criterio.texto}"`, 200));
        }
      }
      const placar = criterios.length ? ` · ${provas.provados.length}/${criterios.length} critério(s) com prova` : '';
      const aprovado = !!r.aprovado && !provas.semProva.length;
      if (aprovado || !novas.length) {
        const resumo = umaLinha(r.resumo || (aprovado ? 'aprovada' : 'com ressalvas'), 120);
        if (!aprovado) return { situacao: 'aviso', detalhe: `ressalvas sem ajuste: ${resumo}${placar}` };
        return { situacao: ajustes ? 'aviso' : undefined, detalhe: ajustes ? `aprovada após ${ajustes} ajuste(s)${placar}` : `aprovada · ${resumo}${placar}` };
      }
      if (rodada > ctx.limites.revisoes) return { situacao: 'aviso', detalhe: `${novas.length} ajuste(s) pedidos além do limite de ${ctx.limites.revisoes} rodada(s)${placar}` };
      // os ajustes viram tarefas da própria spec: o Aplicar e o Verificar rodam de novo aqui
      const arquivo = path.join(dir, 'tarefas.md');
      const grupo = `\n## Revisão ${rodada}\n\n${novas.map((t, i) => `- [ ] R${rodada}.${i + 1} ${t}`).join('\n')}\n`;
      fs.appendFileSync(arquivo, grupo);
      ajustes += novas.length;
      ctx.monitor.log('info', `revisão ${rodada}: ${novas.length} ajuste(s) viraram tarefas`);
      await aplicar.executar(ctx);
      await verificarComCorrecoes(ctx, 'entrega');
      salvar(ctx);
    }
  },
  sucesso: (ctx) => `todas as tarefas de \`${relativo(ctx, pasta(ctx))}/tarefas.md\` (inclusive as da revisão) estão marcadas e as verificações passam`,
  posCondicao: async (ctx) => {
    const p = progresso(pasta(ctx));
    return p.feitas === p.total && (await verificacoesPassam(ctx));
  },
};

const verificar: DefinicaoDoPasso = {
  executar: (ctx) => verificarComCorrecoes(ctx, 'entrega'),
  sucesso: () => 'todas as verificações do loop passam',
  posCondicao: verificacoesPassam,
};

const arquivar: DefinicaoDoPasso = {
  async executar(ctx) {
    const origem = pasta(ctx);
    const destino = pastaArquivada(ctx.c, ctx.etapa);
    if (fs.existsSync(destino) && !fs.existsSync(origem)) return { detalhe: 'já estava arquivada' };
    if (!fs.existsSync(origem)) throw new FalhaDoPasso(`a spec ${relativo(ctx, origem)} não existe`);
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.rmSync(destino, { recursive: true, force: true });
    fs.renameSync(origem, destino);
    ctx.monitor.log('ok', `${relativo(ctx, origem)} → ${relativo(ctx, destino)}`);
    return { detalhe: relativo(ctx, destino) };
  },
  sucesso: (ctx) => `a pasta \`${relativo(ctx, pastaArquivada(ctx.c, ctx.etapa))}\` existe`,
  posCondicao: async (ctx) => fs.existsSync(pastaArquivada(ctx.c, ctx.etapa)),
};

const commitEntrega: DefinicaoDoPasso = {
  async executar(ctx) {
    const { etapa, iteracao } = ctx;
    // a etapa entra como entregue no próprio commit; o hash é gravado depois
    const anterior = { ...etapa };
    etapa.status = 'entregue';
    etapa.entregueEm = new Date().toISOString();
    etapa.iteracao = iteracao.numero;
    etapa.duracaoMs = iteracao.passos.reduce((s, p) => s + p.duracaoMs, 0);
    etapa.custo = iteracao.passos.reduce((s, p) => s + p.custo, 0);
    etapa.passos = iteracao.passos.map(({ id, situacao, duracaoMs, custo, tentativas, detalhe, recuperacoes }) => ({
      id,
      situacao: id === 'commitEntrega' ? 'ok' : situacao,
      duracaoMs,
      custo,
      tentativas,
      detalhe,
      ...(recuperacoes?.length ? { recuperacoes } : {}),
    }));
    etapa.sessoes = ctx.monitor.agora.sessoes.filter((s) => s.passo !== 'planejar');
    salvar(ctx);
    const caminhos = [...(ctx.loop.config.escopo.length ? ctx.loop.config.escopo : ['.']), ...caminhosDoLoop(ctx)];
    let r: ResultadoDoPasso;
    try {
      r = commit(ctx, `${ctx.loop.config.prefixoCommit}: ${iteracao.titulo || etapa.titulo.toLowerCase()}`, [...new Set(caminhos)]);
    } catch (erro) {
      Object.assign(etapa, anterior);
      salvar(ctx);
      throw erro;
    }
    if (r.situacao !== 'pulado') etapa.commit = r.commits;
    return r.situacao === 'pulado' ? { situacao: 'ok', detalhe: `entregue sem commit (${r.detalhe})` } : r;
  },
  sucesso: () => 'a entrega foi commitada',
};

export const DEFINICOES: Record<IdPasso, DefinicaoDoPasso> = {
  propor,
  partida,
  commitProposta,
  aplicar,
  verificar,
  revisar,
  arquivar,
  commitEntrega,
};
