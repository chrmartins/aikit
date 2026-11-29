/**
 * Edição do plano de um loop parado: incluir, editar, remover e mover etapas
 * pendentes; incluir, renomear e remover fases.
 *
 * Regras (o que já aconteceu não muda):
 * - etapas entregues e a etapa em andamento ficam travadas;
 * - etapas novas e movidas só entram depois da última etapa travada, para a
 *   numeração das entregues não mudar;
 * - specs já escritas de etapas removidas, ou de propostas antecipadas cuja
 *   descrição mudou, vão para `specs/removidas/` (nada se perde);
 * - depois de cada mudança, as etapas são renumeradas e as pastas das specs, renomeadas.
 *
 * Cada mudança fica registrada em `historicoDoPlano`.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Projeto } from '../projeto.js';
import { carimboLongo, kebab, umaLinha } from '../util/formato.js';
import { usuario } from '../util/git.js';
import { renumerar } from './fases.js';
import { caminhos, etapas, gravarLoop, lerLoop, pastaDaSpec, statusEfetivo } from './loops.js';
import type { Etapa, Fase, Loop } from './tipos.js';

export type OperacaoDoPlano =
  | { tipo: 'adicionarEtapa'; fase: number; titulo: string; descricao?: string; /** Posição dentro da fase (sem valor: no fim). */ posicao?: number }
  | { tipo: 'editarEtapa'; etapa: number; titulo?: string; descricao?: string }
  | { tipo: 'removerEtapa'; etapa: number }
  | { tipo: 'moverEtapa'; etapa: number; fase: number; /** Posição dentro da fase de destino (sem valor: no fim). */ posicao?: number }
  | { tipo: 'adicionarFase'; nome: string; /** Índice da fase depois da qual entra (sem valor: no fim). */ depoisDe?: number }
  | { tipo: 'renomearFase'; fase: number; nome: string }
  | { tipo: 'removerFase'; fase: number };

/** Por que uma etapa não pode ser editada (undefined = pode). */
export function travaDaEtapa(loop: Loop, e: Etapa): string | undefined {
  if (e.status === 'entregue') return `a etapa ${e.numero} já foi entregue`;
  if (loop.iteracao?.etapa === e.numero) return `a etapa ${e.numero} está em andamento (termine a etapa ou descarte o loop)`;
  return undefined;
}

/** Posição global (0..N) a partir da qual etapas podem entrar: depois da última travada. */
function primeiraPosicaoLivre(loop: Loop): number {
  const todas = etapas(loop);
  let ultima = -1;
  todas.forEach((e, i) => {
    if (travaDaEtapa(loop, e)) ultima = i;
  });
  return ultima + 1;
}

/** Posição global de um ponto (fase, posição dentro dela). */
function posicaoGlobal(loop: Loop, fase: number, posicao: number): number {
  return loop.fases.slice(0, fase).reduce((s, f) => s + f.etapas.length, 0) + posicao;
}

function faseDoIndice(loop: Loop, indice: number): Fase {
  const fase = loop.fases[indice];
  if (!fase) throw new Error(`a fase ${indice + 1} não existe (o plano tem ${loop.fases.length})`);
  return fase;
}

function etapaDoNumero(loop: Loop, numero: number): { etapa: Etapa; fase: Fase } {
  for (const fase of loop.fases) {
    const etapa = fase.etapas.find((e) => e.numero === numero);
    if (etapa) return { etapa, fase };
  }
  throw new Error(`a etapa ${numero} não existe`);
}

function conferirPosicao(loop: Loop, fase: number, posicao: number) {
  const livre = primeiraPosicaoLivre(loop);
  if (posicaoGlobal(loop, fase, posicao) < livre)
    throw new Error(`etapas novas ou movidas entram depois da etapa ${livre} (as anteriores já foram entregues ou estão em andamento)`);
}

/** Tira a spec já escrita do caminho, guardando em specs/removidas/. */
function guardarSpec(projeto: Projeto, loop: Loop, e: Etapa): string | undefined {
  if (!e.spec) return undefined;
  const c = caminhos(projeto, loop.nome);
  const pasta = pastaDaSpec(c, e);
  if (!fs.existsSync(pasta)) return undefined;
  const destino = path.join(c.specs, 'removidas', `${e.spec}-${carimboLongo()}`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.renameSync(pasta, destino);
  return path.relative(projeto.raiz, destino);
}

const novaEtapa = (titulo: string, descricao: string): Etapa => {
  const t = titulo.trim();
  if (!t) throw new Error('a etapa precisa de um título');
  return { numero: 0, titulo: t, assunto: kebab(t).slice(0, 40) || 'etapa', descricao: descricao.trim() || t, spec: '', specPronta: false, status: 'pendente' };
};

/** Aplica uma operação ao plano (em memória) e devolve a descrição para o histórico. */
export function aplicarNoPlano(projeto: Projeto, loop: Loop, op: OperacaoDoPlano): string {
  switch (op.tipo) {
    case 'adicionarEtapa': {
      const fase = faseDoIndice(loop, op.fase);
      const posicao = Math.min(op.posicao ?? fase.etapas.length, fase.etapas.length);
      conferirPosicao(loop, op.fase, posicao);
      const e = novaEtapa(op.titulo, op.descricao ?? '');
      fase.etapas.splice(posicao, 0, e);
      return `etapa "${e.titulo}" incluída na fase "${fase.nome}"`;
    }
    case 'editarEtapa': {
      const { etapa, fase } = etapaDoNumero(loop, op.etapa);
      const trava = travaDaEtapa(loop, etapa);
      if (trava) throw new Error(trava);
      const antes = etapa.titulo;
      if (op.titulo !== undefined) {
        if (!op.titulo.trim()) throw new Error('a etapa precisa de um título');
        etapa.titulo = op.titulo.trim();
      }
      let guardada: string | undefined;
      if (op.descricao !== undefined && op.descricao.trim() !== etapa.descricao) {
        etapa.descricao = op.descricao.trim() || etapa.titulo;
        // uma proposta antecipada foi escrita para a descrição antiga: será proposta de novo
        if (!etapa.specPronta) guardada = guardarSpec(projeto, loop, etapa);
      }
      return `etapa ${etapa.numero} ("${antes}") da fase "${fase.nome}" editada${guardada ? ` (a proposta antecipada foi para ${guardada})` : ''}`;
    }
    case 'removerEtapa': {
      const { etapa, fase } = etapaDoNumero(loop, op.etapa);
      const trava = travaDaEtapa(loop, etapa);
      if (trava) throw new Error(trava);
      const guardada = guardarSpec(projeto, loop, etapa);
      fase.etapas.splice(fase.etapas.indexOf(etapa), 1);
      return `etapa ${etapa.numero} ("${etapa.titulo}") removida da fase "${fase.nome}"${guardada ? ` (a spec foi para ${guardada})` : ''}`;
    }
    case 'moverEtapa': {
      const { etapa, fase: origem } = etapaDoNumero(loop, op.etapa);
      const trava = travaDaEtapa(loop, etapa);
      if (trava) throw new Error(trava);
      const destino = faseDoIndice(loop, op.fase);
      const indiceOriginal = origem.etapas.indexOf(etapa);
      origem.etapas.splice(indiceOriginal, 1);
      const posicao = Math.min(op.posicao ?? destino.etapas.length, destino.etapas.length);
      try {
        conferirPosicao(loop, op.fase, posicao);
      } catch (erro) {
        origem.etapas.splice(indiceOriginal, 0, etapa);
        throw erro;
      }
      destino.etapas.splice(posicao, 0, etapa);
      return `etapa "${etapa.titulo}" movida para a posição ${posicao + 1} da fase "${destino.nome}"`;
    }
    case 'adicionarFase': {
      const nome = op.nome.trim();
      if (!nome) throw new Error('a fase precisa de um nome');
      if (loop.fases.some((f) => f.nome === nome)) throw new Error(`já existe uma fase "${nome}"`);
      const indice = op.depoisDe === undefined ? loop.fases.length : op.depoisDe + 1;
      if (loop.fases.slice(indice).some((f) => f.etapas.some((e) => travaDaEtapa(loop, e))))
        throw new Error('fases novas entram depois das fases com etapas entregues ou em andamento');
      loop.fases.splice(indice, 0, { nome, etapas: [] });
      return `fase "${nome}" incluída`;
    }
    case 'renomearFase': {
      const fase = faseDoIndice(loop, op.fase);
      const nome = op.nome.trim();
      if (!nome) throw new Error('a fase precisa de um nome');
      if (loop.fases.some((f) => f !== fase && f.nome === nome)) throw new Error(`já existe uma fase "${nome}"`);
      const antes = fase.nome;
      fase.nome = nome;
      if (loop.aprovacaoDeFase?.fase === antes) loop.aprovacaoDeFase.fase = nome;
      return `fase "${antes}" renomeada para "${nome}"`;
    }
    case 'removerFase': {
      const fase = faseDoIndice(loop, op.fase);
      const travada = fase.etapas.find((e) => travaDaEtapa(loop, e));
      if (travada) throw new Error(`${travaDaEtapa(loop, travada)}: a fase "${fase.nome}" não pode ser removida`);
      if (loop.aprovacaoDeFase?.indice === op.fase) throw new Error(`a fase "${fase.nome}" espera aprovação`);
      const guardadas = fase.etapas.map((e) => guardarSpec(projeto, loop, e)).filter(Boolean);
      loop.fases.splice(op.fase, 1);
      if (loop.aprovacaoDeFase && loop.aprovacaoDeFase.indice > op.fase) loop.aprovacaoDeFase.indice--;
      return `fase "${fase.nome}" removida com ${fase.etapas.length} etapa(s)${guardadas.length ? ` (specs em specs/removidas/)` : ''}`;
    }
  }
}

/** Edita o plano de um loop parado: aplica a operação, renumera e grava. */
export function editarPlano(projeto: Projeto, nome: string, op: OperacaoDoPlano): { loop: Loop; descricao: string } {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (statusEfetivo(projeto, loop) === 'executando') throw new Error('pause ou pare o loop antes de editar o plano');
  if (op.tipo === 'removerEtapa' && etapas(loop).length === 1) throw new Error('o plano precisa de pelo menos uma etapa');
  if (op.tipo === 'removerFase' && loop.fases[op.fase] && etapas(loop).length === loop.fases[op.fase].etapas.length)
    throw new Error('o plano precisa de pelo menos uma etapa');
  const descricao = aplicarNoPlano(projeto, loop, op);
  renumerar(projeto, loop);
  loop.historicoDoPlano = [...(loop.historicoDoPlano ?? []), { em: new Date().toISOString(), quem: usuario(projeto.raiz), descricao: umaLinha(descricao, 300) }];
  // um loop concluído que ganhou etapas volta a ter o que fazer
  if (loop.status === 'concluido' && etapas(loop).some((e) => e.status !== 'entregue')) loop.status = 'pausado';
  gravarLoop(projeto, loop);
  return { loop, descricao };
}
