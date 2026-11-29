/** O que a interface (ou o modo sem tela) pode pedir a um loop. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { AGENTES, type IdAgente } from '../agentes/agentes.js';
import { agenteInstalado } from '../agentes/preferencias.js';
import { ARGS_NODE, ENTRADA_CLI, NODE, type Projeto } from '../projeto.js';
import { esperar } from '../util/processo.js';
import {
  apagarLoop,
  caminhos,
  gravarControle,
  gravarLoop,
  lerControle,
  lerLoop,
  lerPid,
  proximaEtapa,
  statusEfetivo,
  vigiaVivo,
} from './loops.js';
import { juntarOrcamento, orcamentoEsgotado } from './orcamento.js';
import { type Loop, type Orcamento, QUALIDADE_PADRAO } from './tipos.js';

/** Motivos que impedem iniciar (vazio = pode iniciar). */
export function conferir(projeto: Projeto, loop: Loop): string[] {
  const problemas: string[] = [];
  const status = statusEfetivo(projeto, loop);
  if (status === 'rascunho') problemas.push('o plano é um rascunho: aprove antes de iniciar');
  if (status === 'executando') problemas.push('o loop já está executando');
  if (!proximaEtapa(loop) && !loop.iteracao) problemas.push('todas as etapas já foram entregues');
  if (loop.aprovacaoDeFase) problemas.push(`a fase "${loop.aprovacaoDeFase.fase}" espera aprovação: aprove ou peça ajustes antes de continuar`);
  const semOrcamento = orcamentoEsgotado(loop);
  if (semOrcamento) problemas.push(`${semOrcamento}: aumente o orçamento antes de continuar`);
  const agente = AGENTES[loop.config.agente ?? 'claude'];
  if (!agenteInstalado(agente.id)) problemas.push(`o ${agente.nome} (\`${agente.binario}\`) não está instalado nesta máquina: ${agente.instalar}, ou troque o agente do loop`);
  return problemas;
}

/** Sobe o vigia em segundo plano, destacado do terminal. Devolve o pid. */
export async function iniciar(projeto: Projeto, nome: string): Promise<number> {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  const problemas = conferir(projeto, loop);
  if (problemas.length) throw new Error(problemas.join('; '));
  const c = caminhos(projeto, nome);
  fs.mkdirSync(c.execucao, { recursive: true });
  const log = fs.openSync(path.join(c.execucao, 'vigia.log'), 'a');
  const filho = spawn(NODE, [...ARGS_NODE, ENTRADA_CLI, 'vigia', nome], {
    cwd: projeto.raiz,
    detached: true,
    stdio: ['ignore', log, log],
    env: { ...process.env, AIKIT_RAIZ: projeto.raiz },
  });
  filho.unref();
  fs.closeSync(log);
  for (let i = 0; i < 40; i++) {
    if (lerPid(c) === filho.pid) break;
    await esperar(100);
  }
  return filho.pid ?? 0;
}

/** Pausa ao fim do passo atual; de novo, cancela o pedido. Devolve o novo estado do pedido. */
export function alternarPausa(projeto: Projeto, nome: string): boolean {
  const c = caminhos(projeto, nome);
  const atual = lerControle(c);
  gravarControle(c, { ...atual, pausar: !atual.pausar });
  return !atual.pausar;
}

/** Para agora: o passo em andamento é encerrado e retomado ao continuar. */
export function parar(projeto: Projeto, nome: string) {
  const c = caminhos(projeto, nome);
  if (vigiaVivo(c)) {
    gravarControle(c, { ...lerControle(c), parar: true });
    return;
  }
  const loop = lerLoop(projeto, nome);
  if (loop?.status === 'executando') {
    loop.status = 'interrompido';
    gravarLoop(projeto, loop);
  }
}

/** Troca o agente (e o modelo) de um loop parado. Vale a partir da próxima sessão. */
export function trocarAgente(projeto: Projeto, nome: string, agente: IdAgente, modelo = '') {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (statusEfetivo(projeto, loop) === 'executando') throw new Error('pause ou pare o loop antes de trocar o agente');
  loop.config.agente = agente;
  loop.config.modelo = modelo.trim() || undefined;
  gravarLoop(projeto, loop);
}

export interface Garantias {
  /** Revisão independente antes de arquivar. */
  revisar?: boolean;
  /** Sem teste novo ou alterado, o Aplicar falha. */
  exigirTestes?: boolean;
  /** Trabalhar na branch `aikit/<nome>` (false: na branch atual). */
  branchPropria?: boolean;
  /** Parar ao fim de cada fase para uma pessoa aprovar. */
  aprovarFases?: boolean;
}

/** Liga ou desliga as garantias de um loop parado. */
export function ajustarGarantias(projeto: Projeto, nome: string, g: Garantias) {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (statusEfetivo(projeto, loop) === 'executando') throw new Error('pause ou pare o loop antes de mudar as garantias');
  const q = { ...QUALIDADE_PADRAO, ...loop.config.qualidade };
  if (g.revisar !== undefined) q.revisar = g.revisar;
  if (g.exigirTestes !== undefined) q.exigirTestes = g.exigirTestes;
  loop.config.qualidade = q;
  if (g.branchPropria !== undefined) loop.config.branch = g.branchPropria ? `aikit/${loop.nome}` : undefined;
  if (g.aprovarFases !== undefined) loop.config.aprovarFases = g.aprovarFases || undefined;
  gravarLoop(projeto, loop);
}

/** Define, muda ou remove (0) os limites do orçamento de um loop parado. */
export function definirOrcamento(projeto: Projeto, nome: string, novo: Partial<Record<keyof Orcamento, number | null>>) {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (statusEfetivo(projeto, loop) === 'executando') throw new Error('pause ou pare o loop antes de mudar o orçamento');
  loop.config.orcamento = juntarOrcamento(loop.config.orcamento, novo);
  gravarLoop(projeto, loop);
  return loop.config.orcamento;
}

export function aprovar(projeto: Projeto, nome: string) {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (loop.status !== 'rascunho') throw new Error(`o loop está ${loop.status}, não é um rascunho`);
  loop.status = 'pendente';
  gravarLoop(projeto, loop);
}

export function descartar(projeto: Projeto, nome: string) {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (vigiaVivo(caminhos(projeto, nome))) throw new Error('pare o loop antes de descartar');
  apagarLoop(projeto, nome);
}
