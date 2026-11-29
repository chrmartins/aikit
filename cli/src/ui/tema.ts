import type { Desfecho, SituacaoDeTeste } from '../../../core/src/esteira/execucao.js';
import type { Nivel, Situacao, StatusLoop } from '../../../core/src/loops/tipos.js';

export const CINZA_APAGADO = '#545d68';
export const FUNDO_SELECAO = '#0f2e36';
export const DEGRADE = ['#FF8C42', '#FF6F61', '#F25CA2', '#9D6BFF'];

export const MARCA: Record<Situacao, { icone: string; cor: string }> = {
  pendente: { icone: '·', cor: 'gray' },
  rodando: { icone: '▶', cor: 'cyan' },
  ok: { icone: '✔', cor: 'green' },
  aviso: { icone: '!', cor: 'yellow' },
  falhou: { icone: '✖', cor: 'red' },
  pulado: { icone: '–', cor: 'gray' },
};

export const MARCA_TESTE: Record<SituacaoDeTeste, { icone: string; cor: string }> = {
  pendente: { icone: '○', cor: 'gray' },
  rodando: { icone: '▶', cor: 'cyan' },
  ok: { icone: '✔', cor: 'green' },
  aviso: { icone: '!', cor: 'yellow' },
  falhou: { icone: '✘', cor: 'red' },
  pulado: { icone: '–', cor: 'gray' },
};

export const COR_DESFECHO: Record<Desfecho, string> = { executando: 'cyan', sucesso: 'green', avisos: 'yellow', falha: 'red', cancelado: 'gray' };
export const ROTULO_DESFECHO: Record<Desfecho, string> = {
  executando: 'executando',
  sucesso: '✔ passou',
  avisos: '! com avisos',
  falha: '✘ falhou',
  cancelado: '■ cancelada',
};

export const STATUS: Record<StatusLoop, { icone: string; cor: string; rotulo: string }> = {
  rascunho: { icone: '✎', cor: 'gray', rotulo: 'RASCUNHO' },
  pendente: { icone: '○', cor: 'gray', rotulo: 'PENDENTE' },
  executando: { icone: '▶', cor: 'cyan', rotulo: 'EXECUTANDO' },
  aguardando: { icone: '◉', cor: 'magenta', rotulo: 'AGUARDANDO VOCÊ' },
  pausado: { icone: '‖', cor: 'yellow', rotulo: 'PAUSADO' },
  falhou: { icone: '✖', cor: 'red', rotulo: 'FALHOU' },
  interrompido: { icone: '■', cor: 'white', rotulo: 'INTERROMPIDO' },
  concluido: { icone: '✔', cor: 'green', rotulo: 'CONCLUÍDO' },
};

export const NIVEL: Record<Nivel, { rotulo: string; cor?: string; bold?: boolean }> = {
  info: { rotulo: 'INFO' },
  ok: { rotulo: 'OK', cor: 'green' },
  aviso: { rotulo: 'AVISO', cor: 'yellow' },
  erro: { rotulo: 'ERRO', cor: 'red' },
  passo: { rotulo: 'PASSO', bold: true },
  claude: { rotulo: 'CLAUDE', bold: true },
  comando: { rotulo: 'COMANDO', cor: 'cyan' },
  saida: { rotulo: 'SAÍDA', cor: 'gray' },
};
