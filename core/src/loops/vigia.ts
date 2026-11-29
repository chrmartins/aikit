/**
 * O vigia: processo separado da interface que executa o loop até o fim (ou até
 * pausar, falhar ou precisar de uma pessoa). Fechar a interface não para o loop.
 *
 *   aikit vigia <nome>
 */
import fs from 'node:fs';
import type { Projeto } from '../projeto.js';
import { gravarTexto } from '../util/arquivos.js';
import { mensagemDeErro } from '../util/formato.js';
import { foraDaBranch, irParaBranchEmTodos } from '../repositorios.js';
import { matarFilhos, processoVivo } from '../util/processo.js';
import { faseParaAprovar, pedirAprovacao, textoDaAprovacao } from './fases.js';
import { executarIteracao } from './iteracao.js';
import { OrcamentoEsgotado, orcamentoEsgotado } from './orcamento.js';
import { caminhos, etapa, gravarLoop, lerControle, lerLoop, lerPid, limites, proximaEtapa } from './loops.js';
import { Monitor } from './monitor.js';
import { sistema } from './prompts.js';
import type { StatusLoop } from './tipos.js';

export async function executarVigia(projeto: Projeto, nome: string): Promise<StatusLoop> {
  const c = caminhos(projeto, nome);
  const inicial = lerLoop(projeto, nome);
  if (!inicial) throw new Error(`loop "${nome}" não encontrado`);
  const outro = lerPid(c);
  if (outro && outro !== process.pid && processoVivo(outro)) throw new Error(`o loop "${nome}" já está rodando (pid ${outro})`);
  if (inicial.status === 'rascunho') throw new Error('o plano ainda é um rascunho: aprove antes de iniciar');

  fs.mkdirSync(c.execucao, { recursive: true });
  gravarTexto(c.pid, String(process.pid));
  fs.rmSync(c.controle, { force: true });
  const monitor = new Monitor(c);
  const controlador = new AbortController();
  const vigiarControle = setInterval(() => {
    if (lerControle(c).parar && !controlador.signal.aborted) {
      monitor.log('aviso', 'parada pedida: encerrando o passo em andamento');
      controlador.abort();
      matarFilhos();
    }
  }, 1000);
  const encerrar = () => {
    controlador.abort();
    matarFilhos();
  };
  process.on('SIGTERM', encerrar);
  process.on('SIGINT', encerrar);

  inicial.status = 'executando';
  inicial.totais.execucoes++;
  inicial.ultimaExecucao = { inicio: new Date().toISOString() };
  gravarLoop(projeto, inicial);
  monitor.log('info', `vigia iniciado (pid ${process.pid}) · execução ${inicial.totais.execucoes}`);
  monitor.descarregar();

  let final: StatusLoop = 'concluido';
  let motivo: string | undefined;
  let oQueFazer: string | undefined;
  let entreguesAgora = 0;
  try {
    for (;;) {
      const loop = lerLoop(projeto, nome);
      if (!loop) throw new Error('o loop.json sumiu');
      const alvo = loop.iteracao ? etapa(loop, loop.iteracao.etapa) : proximaEtapa(loop);
      if (!alvo) {
        final = 'concluido';
        motivo = 'todas as etapas entregues';
        break;
      }
      const max = limites(loop.config).iteracoesPorExecucao;
      if (max > 0 && entreguesAgora >= max) {
        final = 'pausado';
        motivo = `limite de ${max} etapa(s) por execução`;
        break;
      }
      if (lerControle(c).pausar) {
        final = 'pausado';
        motivo = 'pausado entre etapas';
        break;
      }
      if (loop.aprovacaoDeFase) {
        final = 'aguardando';
        ({ motivo, oQueFazer } = textoDaAprovacao(loop));
        break;
      }
      const semOrcamento = orcamentoEsgotado(loop);
      if (semOrcamento) {
        final = 'pausado';
        motivo = semOrcamento;
        oQueFazer = new OrcamentoEsgotado(semOrcamento, loop.nome).oQueFazer;
        break;
      }
      // o loop trabalha na sua branch: a main (ou a branch de quem iniciou) não recebe os commits
      if (loop.config.branch && projeto.git && foraDaBranch(projeto, loop.config.branch).length) {
        const r = irParaBranchEmTodos(projeto, loop.config.branch);
        for (const m of r.mudancas) monitor.log('info', m);
        if (r.erro) {
          final = 'aguardando';
          motivo = `não consegui trocar para a branch ${loop.config.branch}: ${r.erro}`;
          oQueFazer = `commite ou guarde as mudanças pendentes (ou troque para ${loop.config.branch} você mesmo) e continue o loop`;
          break;
        }
      }
      const fim = await executarIteracao(
        { projeto, c, monitor, sinal: controlador.signal, sistema: sistema(loop, c) },
        loop,
        alvo,
      );
      if (fim.tipo === 'entregue') {
        entreguesAgora++;
        // última etapa de uma fase, com aprovação por fase: para e espera uma pessoa
        const depois = lerLoop(projeto, nome);
        const fase = depois && faseParaAprovar(depois, alvo.numero);
        if (depois && fase) {
          pedirAprovacao(depois, fase);
          gravarLoop(projeto, depois);
          monitor.log('aviso', `fase "${fase.nome}" entregue: esperando aprovação`);
          final = 'aguardando';
          ({ motivo, oQueFazer } = textoDaAprovacao(depois));
          break;
        }
        continue;
      }
      final = fim.status;
      motivo = fim.motivo;
      oQueFazer = fim.oQueFazer;
      break;
    }
  } catch (erro) {
    final = 'falhou';
    motivo = `erro do aikit: ${mensagemDeErro(erro)}`;
    monitor.log('erro', motivo);
  } finally {
    clearInterval(vigiarControle);
    process.off('SIGTERM', encerrar);
    process.off('SIGINT', encerrar);
    const loop = lerLoop(projeto, nome);
    if (loop) {
      loop.status = final;
      loop.ultimaExecucao = { ...(loop.ultimaExecucao ?? { inicio: new Date().toISOString() }), fim: new Date().toISOString(), desfecho: final, motivo, oQueFazer };
      gravarLoop(projeto, loop);
    }
    const nivel = final === 'concluido' ? 'ok' : final === 'falhou' ? 'erro' : final === 'aguardando' ? 'aviso' : 'info';
    monitor.log(nivel, `vigia encerrado: ${final}${motivo ? ` · ${motivo}` : ''}${oQueFazer ? ` · o que fazer: ${oQueFazer}` : ''}`);
    monitor.atualizar({ paralelo: undefined, sessaoAtual: undefined, espera: undefined, tarefas: undefined });
    monitor.descarregar();
    fs.rmSync(c.controle, { force: true });
    if (lerPid(c) === process.pid) fs.rmSync(c.pid, { force: true });
  }
  return final;
}
