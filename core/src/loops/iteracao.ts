/**
 * Uma iteração: entrega uma etapa percorrendo os passos fixos, com tentativas,
 * recuperação por agente e retomada exata (o loop.json é gravado antes e depois
 * de cada tentativa).
 */
import { head } from '../util/git.js';
import { variosRepositorios } from '../projeto.js';
import { commitDoProjeto, headsDoProjeto } from '../repositorios.js';
import { mensagemDeErro, umaLinha } from '../util/formato.js';
import { respostaEstruturada } from '../agentes/sessao.js';
import { OrcamentoEsgotado } from './orcamento.js';
import {
  Cancelado,
  claude,
  conferirOrcamento,
  type Contexto,
  estadoDoRepositorio,
  FalhaDoPasso,
  PrecisaPessoa,
  salvar,
  valoresBase,
} from './contexto.js';
import { type CaminhosDoLoop, faseDe, lerControle, limites } from './loops.js';
import type { Monitor } from './monitor.js';
import { DEFINICOES } from './passos.js';
import { contarArquivosDeTeste } from './qualidade.js';
import { registrarAprendizado } from '../memoria/aprendizados.js';
import { ESQUEMA_RECUPERACAO, montarPrompt } from './prompts.js';
import type { Projeto } from '../projeto.js';
import { type Etapa, type Iteracao, type Loop, nomeDoPasso, PASSOS, type PassoIteracao, type Recuperacao, type StatusLoop } from './tipos.js';

export type FimDaIteracao =
  | { tipo: 'entregue' }
  | { tipo: 'parou'; status: Exclude<StatusLoop, 'executando' | 'concluido' | 'rascunho' | 'pendente'>; motivo: string; oQueFazer?: string };

const AUTENTICACAO = /not logged in|please run \/login|invalid api key|permission denied \(publickey\)|authentication failed|\b401\b|unauthorized/i;
const ERROS_DE_PROGRAMACAO = [TypeError, ReferenceError, SyntaxError, RangeError];

/** Assinatura estável de uma falha: passo + primeira linha, sem números, hashes e caminhos. */
export function assinatura(passo: string, mensagem: string): string {
  const primeira = (mensagem.split('\n').find((l) => l.trim()) ?? '').toLowerCase();
  return `${passo}:${primeira
    .replace(/(\/[\w.@+-]+)+\/([\w.@+-]+)/g, '$2')
    .replace(/\b[0-9a-f]{7,40}\b/g, '#')
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .trim()}`;
}

export function novaIteracao(loop: Loop, etapa: Etapa, commitInicial: string): Iteracao {
  return {
    numero: loop.totais.iteracoes + 1,
    etapa: etapa.numero,
    inicio: new Date().toISOString(),
    commitInicial,
    passoAtual: 0,
    passos: PASSOS.map((p) => ({ id: p.id, situacao: 'pendente', duracaoMs: 0, custo: 0, tentativas: 0 })),
  };
}

const textoDoErro = (erro: unknown) => {
  const cauda = erro instanceof FalhaDoPasso ? (erro.detalhes.cauda ?? []) : [];
  return [mensagemDeErro(erro), ...cauda.slice(-40)].join('\n');
};

/** Uma sessão do Claude focada no erro. Quem decide se resolveu é a pós-condição. */
async function recuperar(ctx: Contexto, passo: PassoIteracao, erro: unknown): Promise<Recuperacao> {
  const definicao = DEFINICOES[passo.id];
  const anteriores = (passo.recuperacoes ?? [])
    .map((r) => `- ${r.numero}: ${umaLinha(r.erro, 160)} → ${r.oQueFez ? umaLinha(r.oQueFez, 200) : '(sem relato)'} · ${r.resolvida ? 'resolveu' : 'não resolveu'}`)
    .join('\n');
  const numero = (passo.recuperacoes?.length ?? 0) + 1;
  ctx.monitor.log('passo', `Recuperação ${numero} · ${nomeDoPasso(passo.id)}`);
  ctx.loop.totais.recuperacoes++;
  const custoAntes = passo.custo;
  const registro: Recuperacao = { numero, erro: umaLinha(mensagemDeErro(erro), 500), resolvida: false, custo: 0, em: new Date().toISOString() };
  passo.recuperacoes = [...(passo.recuperacoes ?? []), registro];
  salvar(ctx);
  try {
    const fim = await claude(
      ctx,
      `recuperar-${passo.id}-${numero}`,
      'recuperar',
      montarPrompt('recuperar', {
        ...valoresBase(ctx),
        PASSO: nomeDoPasso(passo.id),
        SUCESSO: definicao.sucesso(ctx),
        ERRO: textoDoErro(erro),
        STATUS: estadoDoRepositorio(ctx),
        ANTERIORES: anteriores || '(nenhuma)',
      }),
      { esquema: ESQUEMA_RECUPERACAO },
    );
    const r = respostaEstruturada<{ causa?: string; oQueFez?: string; precisaPessoa?: boolean; oQueFazer?: string }>(fim.resultado);
    registro.causa = r?.causa;
    registro.oQueFez = r?.oQueFez;
    registro.precisaPessoa = !!r?.precisaPessoa;
    if (r?.precisaPessoa) throw new PrecisaPessoa(registro.causa || registro.erro, r.oQueFazer || 'confira o erro no log e continue o loop');
  } finally {
    registro.custo = passo.custo - custoAntes;
    salvar(ctx);
  }
  return registro;
}

export interface Ambiente {
  projeto: Projeto;
  c: CaminhosDoLoop;
  monitor: Monitor;
  sinal: AbortSignal;
  sistema: string;
}

/** Executa (ou retoma) a iteração da etapa até entregar, pausar ou parar. */
export async function executarIteracao(amb: Ambiente, loop: Loop, etapa: Etapa): Promise<FimDaIteracao> {
  const { projeto, monitor } = amb;
  if (!loop.iteracao || loop.iteracao.etapa !== etapa.numero) {
    const varios = variosRepositorios(projeto);
    loop.iteracao = novaIteracao(loop, etapa, !projeto.git ? '' : varios ? commitDoProjeto(projeto) : head(projeto.raiz));
    if (varios) loop.iteracao.bases = headsDoProjeto(projeto);
    // nenhum arquivo de teste pode sumir até a entrega
    if (loop.config.qualidade) loop.iteracao.arquivosDeTeste = contarArquivosDeTeste(projeto, loop, amb.c);
    loop.totais.iteracoes++;
    monitor.atualizar({ sessoes: [], atividades: [] });
  }
  const iteracao = loop.iteracao;
  for (const p of iteracao.passos) if (p.situacao === 'rodando') p.situacao = 'pendente';
  const fase = faseDe(loop, etapa.numero) ?? loop.fases[0];
  const ctx: Contexto = {
    ...amb,
    loop,
    fase,
    etapa,
    total: loop.fases.reduce((s, f) => s + f.etapas.length, 0),
    iteracao,
    passo: iteracao.passos[iteracao.passoAtual] ?? iteracao.passos[0],
    limites: limites(loop.config),
  };
  salvar(ctx);
  monitor.contexto = { etapa: etapa.numero };
  monitor.log('passo', `Etapa ${etapa.numero} · ${etapa.titulo} (iteração ${iteracao.numero})`);
  let recuperacoesUsadas = iteracao.passos.reduce((s, p) => s + (p.recuperacoes?.length ?? 0), 0);

  for (let i = iteracao.passoAtual; i < iteracao.passos.length; i++) {
    const passo = iteracao.passos[i];
    const definicao = DEFINICOES[passo.id];
    ctx.passo = passo;
    iteracao.passoAtual = i;
    monitor.contexto = { etapa: etapa.numero, passo: passo.id };
    monitor.atualizar({ iteracao: iteracao.numero, etapa: etapa.numero, passo: i, passoDesde: Date.now(), tarefas: undefined, aviso: undefined, espera: undefined });
    monitor.log('passo', nomeDoPasso(passo.id));
    let ultimaAssinatura: string | undefined;
    // cada execução do vigia dá ao passo um orçamento novo de tentativas (a retomada depois de uma falha)
    let tentativasAgora = 0;

    for (;;) {
      passo.situacao = 'rodando';
      passo.tentativas++;
      tentativasAgora++;
      salvar(ctx);
      const inicio = Date.now();
      const contar = () => {
        const ms = Date.now() - inicio;
        passo.duracaoMs += ms;
        loop.totais.duracaoMs += ms;
      };
      try {
        conferirOrcamento(ctx);
        const r = await definicao.executar(ctx);
        contar();
        const recuperado = passo.recuperacoes?.some((x) => x.resolvida);
        passo.situacao = r.situacao ?? (recuperado ? 'aviso' : 'ok');
        passo.detalhe = recuperado && !r.situacao ? `recuperado · ${r.detalhe ?? ''}`.replace(/ · $/, '') : r.detalhe;
        salvar(ctx);
        monitor.log(passo.situacao === 'pulado' ? 'info' : 'ok', `${nomeDoPasso(passo.id)}: ${passo.situacao}${passo.detalhe ? ` · ${passo.detalhe}` : ''}`);
        break;
      } catch (erro) {
        contar();
        if (erro instanceof Cancelado || amb.sinal.aborted) {
          passo.situacao = 'pendente';
          salvar(ctx);
          return { tipo: 'parou', status: 'interrompido', motivo: 'parado por uma pessoa' };
        }
        // orçamento acabou: o passo volta para pendente e recomeça quando o loop continuar
        if (erro instanceof OrcamentoEsgotado) {
          passo.situacao = 'pendente';
          passo.tentativas = Math.max(0, passo.tentativas - 1);
          salvar(ctx);
          monitor.log('aviso', erro.message);
          return { tipo: 'parou', status: 'pausado', motivo: erro.message, oQueFazer: erro.oQueFazer };
        }
        const texto = mensagemDeErro(erro);
        monitor.log('erro', `${nomeDoPasso(passo.id)}: ${texto}`);
        const falhar = (motivo: string): FimDaIteracao => {
          passo.situacao = 'falhou';
          passo.detalhe = umaLinha(texto, 160);
          loop.totais.falhas++;
          salvar(ctx);
          return { tipo: 'parou', status: 'falhou', motivo };
        };
        if (erro instanceof PrecisaPessoa || AUTENTICACAO.test(textoDoErro(erro))) {
          passo.situacao = 'falhou';
          passo.detalhe = umaLinha(texto, 160);
          salvar(ctx);
          return {
            tipo: 'parou',
            status: 'aguardando',
            motivo: texto,
            oQueFazer: erro instanceof PrecisaPessoa ? erro.oQueFazer : 'confira a autenticação (claude, git) indicada no erro e continue o loop',
          };
        }
        if (ERROS_DE_PROGRAMACAO.some((tipo) => erro instanceof tipo))
          return falhar(`erro interno do aikit em ${nomeDoPasso(passo.id)}: ${texto}`);
        const esta = assinatura(passo.id, texto);
        if (tentativasAgora >= ctx.limites.tentativasPorPasso)
          return falhar(`${nomeDoPasso(passo.id)} falhou ${passo.tentativas} vez(es): ${texto}`);
        if (recuperacoesUsadas >= ctx.limites.recuperacoesPorIteracao)
          return falhar(`a iteração usou as ${ctx.limites.recuperacoesPorIteracao} recuperações: ${texto}`);
        if (esta === ultimaAssinatura) return falhar(`o mesmo erro voltou depois da recuperação: ${texto}`);
        ultimaAssinatura = esta;
        recuperacoesUsadas++;
        let registro: Recuperacao;
        try {
          registro = await recuperar(ctx, passo, erro);
        } catch (falha) {
          if (falha instanceof Cancelado || amb.sinal.aborted) {
            passo.situacao = 'pendente';
            salvar(ctx);
            return { tipo: 'parou', status: 'interrompido', motivo: 'parado por uma pessoa' };
          }
          if (falha instanceof PrecisaPessoa) {
            passo.situacao = 'falhou';
            salvar(ctx);
            return { tipo: 'parou', status: 'aguardando', motivo: falha.message, oQueFazer: falha.oQueFazer };
          }
          monitor.log('erro', `a recuperação falhou: ${mensagemDeErro(falha)}`);
          continue;
        }
        if (definicao.posCondicao && (await definicao.posCondicao(ctx).catch(() => false))) {
          registro.resolvida = true;
          loop.totais.recuperacoesResolvidas++;
          // o que resolveu uma falha vale para as próximas sessões
          if (registro.causa || registro.oQueFez)
            registrarAprendizado(amb.c, {
              etapa: etapa.numero,
              origem: `recuperação em ${nomeDoPasso(passo.id)}`,
              texto: `${registro.causa ?? umaLinha(registro.erro, 160)}${registro.oQueFez ? ` → ${registro.oQueFez}` : ''}`,
            });
          passo.situacao = 'aviso';
          passo.detalhe = 'recuperado';
          salvar(ctx);
          monitor.log('ok', `recuperação ${registro.numero} resolveu: ${registro.causa ?? 'pós-condição cumprida'}`);
          break;
        }
        monitor.log('info', `recuperação ${registro.numero} aplicada; ${nomeDoPasso(passo.id)} roda de novo`);
      }
    }

    iteracao.passoAtual = i + 1;
    salvar(ctx);
    if (i < iteracao.passos.length - 1 && lerControle(amb.c).pausar)
      return { tipo: 'parou', status: 'pausado', motivo: `pausado depois de "${nomeDoPasso(passo.id)}"` };
  }

  loop.iteracao = null;
  loop.totais.entregues++;
  salvar(ctx);
  monitor.log('ok', `Etapa ${etapa.numero} entregue${etapa.commit ? ` · commit ${etapa.commit}` : ''}`);
  return { tipo: 'entregue' };
}
