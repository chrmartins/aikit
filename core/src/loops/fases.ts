/**
 * Aprovação ao fim de cada fase: com `config.aprovarFases`, quando a última
 * etapa de uma fase é entregue (e ainda há fases pela frente), o loop para e
 * espera uma pessoa revisar a fase. Ela aprova (o loop segue para a próxima
 * fase) ou pede ajustes: o pedido vira uma etapa nova no fim da fase, entregue
 * como qualquer outra, e a fase volta para a revisão quando ela terminar.
 */
import fs from 'node:fs';
import type { Projeto } from '../projeto.js';
import { kebab, umaLinha } from '../util/formato.js';
import { usuario } from '../util/git.js';
import { caminhos, etapas, gravarLoop, lerLoop, pastaDaSpec, statusEfetivo } from './loops.js';
import type { Etapa, Fase, Loop } from './tipos.js';

const dois = (n: number) => String(n).padStart(2, '0');

/** A fase de uma etapa. */
export const faseDaEtapa = (loop: Loop, numero: number): Fase | undefined => loop.fases.find((f) => f.etapas.some((e) => e.numero === numero));

/**
 * A fase que acabou de terminar com a entrega desta etapa e precisa de
 * aprovação: todas as etapas dela entregues e alguma fase depois com etapa pendente.
 */
export function faseParaAprovar(loop: Loop, etapaEntregue: number): Fase | undefined {
  if (!loop.config.aprovarFases) return undefined;
  const fase = faseDaEtapa(loop, etapaEntregue);
  if (!fase || fase.etapas.some((e) => e.status !== 'entregue')) return undefined;
  const indice = loop.fases.indexOf(fase);
  const temMais = loop.fases.slice(indice + 1).some((f) => f.etapas.some((e) => e.status !== 'entregue'));
  return temMais ? fase : undefined;
}

/** Registra a fase como pendente de aprovação (o vigia para em seguida). */
export function pedirAprovacao(loop: Loop, fase: Fase) {
  const indice = loop.fases.indexOf(fase);
  loop.aprovacaoDeFase = {
    fase: fase.nome,
    indice,
    desde: new Date().toISOString(),
    proxima: loop.fases.slice(indice + 1).find((f) => f.etapas.some((e) => e.status !== 'entregue'))?.nome,
    commits: fase.etapas.map((e) => e.commit).filter((c): c is string => !!c),
  };
}

/** O texto da espera, para o motivo e o "o que fazer" do loop. */
export function textoDaAprovacao(loop: Loop): { motivo: string; oQueFazer: string } {
  const a = loop.aprovacaoDeFase!;
  const fase = loop.fases[a.indice];
  return {
    motivo: `a fase "${a.fase}" foi entregue (${fase?.etapas.length ?? 0} etapa(s)) e espera a sua aprovação${a.proxima ? ` antes da fase "${a.proxima}"` : ''}`,
    oQueFazer: `revise a fase (commits ${a.commits.join(', ') || '—'}) e aprove (aikit loops:aprovar-fase --loop=${loop.nome}) ou peça ajustes (aikit loops:ajustes --loop=${loop.nome} --texto="…")`,
  };
}

function loopParado(projeto: Projeto, nome: string): Loop {
  const loop = lerLoop(projeto, nome);
  if (!loop) throw new Error(`loop "${nome}" não encontrado`);
  if (statusEfetivo(projeto, loop) === 'executando') throw new Error('o loop está executando');
  if (!loop.aprovacaoDeFase) throw new Error('nenhuma fase espera aprovação neste loop');
  return loop;
}

/** Aprova a fase pendente: o loop pode seguir para a próxima. */
export function aprovarFase(projeto: Projeto, nome: string, comentario?: string) {
  const loop = loopParado(projeto, nome);
  const a = loop.aprovacaoDeFase!;
  loop.fasesAprovadas = [...(loop.fasesAprovadas ?? []), { fase: a.fase, em: new Date().toISOString(), quem: usuario(projeto.raiz), decisao: 'aprovada', comentario }];
  loop.aprovacaoDeFase = undefined;
  if (loop.status === 'aguardando') loop.status = 'pausado';
  gravarLoop(projeto, loop);
  return loop;
}

/**
 * Pede ajustes na fase pendente: o texto vira uma etapa nova no fim da fase.
 * As etapas seguintes são renumeradas (e as pastas das specs já escritas, renomeadas).
 */
export function pedirAjustes(projeto: Projeto, nome: string, texto: string): Etapa {
  const pedido = texto.trim();
  if (!pedido) throw new Error('descreva os ajustes que a fase precisa');
  const loop = loopParado(projeto, nome);
  const a = loop.aprovacaoDeFase!;
  const fase = loop.fases[a.indice];
  if (!fase) throw new Error(`a fase "${a.fase}" não existe mais no plano`);
  const rodada = (loop.fasesAprovadas ?? []).filter((r) => r.fase === a.fase && r.decisao === 'ajustes').length + 1;
  const nova: Etapa = {
    numero: 0,
    titulo: `Ajustes da fase ${a.fase}${rodada > 1 ? ` (${rodada})` : ''}`,
    assunto: kebab(`ajustes ${a.fase}`).slice(0, 40) || 'ajustes',
    descricao: `Ajustes pedidos na revisão da fase "${a.fase}":\n${pedido}`,
    spec: '',
    specPronta: false,
    status: 'pendente',
  };
  fase.etapas.push(nova);
  renumerar(projeto, loop);
  loop.fasesAprovadas = [...(loop.fasesAprovadas ?? []), { fase: a.fase, em: new Date().toISOString(), quem: usuario(projeto.raiz), decisao: 'ajustes', comentario: umaLinha(pedido, 500) }];
  loop.aprovacaoDeFase = undefined;
  if (loop.status === 'aguardando') loop.status = 'pausado';
  gravarLoop(projeto, loop);
  return nova;
}

/**
 * Numera as etapas de novo (1..N no loop inteiro). Nas etapas pendentes que
 * mudaram de número, a spec ganha o nome novo e a pasta já escrita é renomeada.
 */
export function renumerar(projeto: Projeto, loop: Loop) {
  const c = caminhos(projeto, loop.nome);
  // primeiro para nomes temporários, para uma pasta não ocupar o nome da outra
  const mudancas: { etapa: Etapa; antiga?: string; nova: string }[] = [];
  etapas(loop).forEach((e, i) => {
    const numero = i + 1;
    if (e.status === 'entregue') {
      e.numero = numero;
      return;
    }
    const spec = `${dois(numero)}-${e.assunto}`;
    if (e.numero === numero && e.spec === spec) return;
    mudancas.push({ etapa: e, antiga: e.spec ? pastaDaSpec(c, e) : undefined, nova: spec });
    e.numero = numero;
  });
  const temporarias = mudancas.map((m) => {
    if (!m.antiga || !fs.existsSync(m.antiga)) return undefined;
    const tmp = `${m.antiga}.renumerando`;
    fs.renameSync(m.antiga, tmp);
    return tmp;
  });
  mudancas.forEach((m, i) => {
    m.etapa.spec = m.nova;
    const tmp = temporarias[i];
    if (tmp) fs.renameSync(tmp, pastaDaSpec(c, m.etapa));
  });
}
