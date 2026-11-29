/** Leitura (só leitura) do que o vigia grava, já no formato que as telas usam. */
import { caminhos, etapas, lerAgora, lerControle, lerLoop, statusEfetivo } from '../../../../core/src/loops/loops.js';
import type { Agora, Etapa, Fase, Loop, Situacao, StatusLoop } from '../../../../core/src/loops/tipos.js';
import type { Projeto } from '../../../../core/src/projeto.js';

export interface EstadoDoLoop {
  loop: Loop;
  status: StatusLoop;
  agora?: Agora;
  /** Pausa pedida e ainda não atendida. */
  pausaPedida: boolean;
  lidoEm: number;
}

export function lerEstado(projeto: Projeto, nome: string): EstadoDoLoop | undefined {
  const loop = lerLoop(projeto, nome);
  if (!loop) return undefined;
  const c = caminhos(projeto, nome);
  const status = statusEfetivo(projeto, loop);
  return {
    loop,
    status,
    agora: status === 'executando' ? lerAgora(c) : lerAgora(c),
    pausaPedida: status === 'executando' && lerControle(c).pausar,
    lidoEm: Date.now(),
  };
}

export function situacaoDaEtapa(loop: Loop, e: Etapa, status: StatusLoop): Situacao {
  if (e.status === 'entregue') return e.passos?.some((p) => p.situacao === 'aviso') ? 'aviso' : 'ok';
  if (loop.iteracao?.etapa === e.numero) {
    if (loop.iteracao.passos.some((p) => p.situacao === 'falhou')) return 'falhou';
    return status === 'executando' ? 'rodando' : 'aviso';
  }
  return 'pendente';
}

export function situacaoDaFase(loop: Loop, f: Fase, status: StatusLoop): Situacao {
  const s = f.etapas.map((e) => situacaoDaEtapa(loop, e, status));
  if (s.every((x) => x === 'ok' || x === 'aviso')) return 'ok';
  if (s.includes('falhou')) return 'falhou';
  if (s.includes('rodando')) return 'rodando';
  if (s.some((x) => x !== 'pendente')) return status === 'executando' ? 'rodando' : 'aviso';
  return 'pendente';
}

export const feitas = (f: Fase) => f.etapas.filter((e) => e.status === 'entregue').length;

/** Etapa em foco: a da iteração, senão a próxima pendente, senão a última. */
export function etapaEmFoco(loop: Loop): number {
  if (loop.iteracao) return loop.iteracao.etapa;
  const todas = etapas(loop);
  return (todas.find((e) => e.status !== 'entregue') ?? todas[todas.length - 1])?.numero ?? 1;
}

/** Tempo total, contando o passo em andamento. */
export function tempoTotal(e: EstadoDoLoop, agora = Date.now()): number {
  const vivo = e.status === 'executando' && e.agora?.passoDesde ? Math.max(0, agora - e.agora.passoDesde) : 0;
  return e.loop.totais.duracaoMs + vivo;
}
