/** O conteúdo do menu: grupos fixos + o que o .aikit/config.json declarar. */
import { listarSkills } from '../../../../core/src/memoria/skills.js';
import { AGENTES } from '../../../../core/src/agentes/agentes.js';
import { agentePadrao, modeloPreferido } from '../../../../core/src/agentes/preferencias.js';
import fs from 'node:fs';
import { arquivoDeConfig, type ItemExtra, lerConfig, NOME_DO_TIPO, TIPOS_DE_TESTE, type TipoDeTeste } from '../../../../core/src/config.js';
import { listarLoops, statusEfetivo } from '../../../../core/src/loops/loops.js';
import type { Projeto } from '../../../../core/src/projeto.js';
import type { Tela } from '../App.js';

export type Parte = { texto: string; cor?: string };

export interface ItemMenu {
  id: string;
  nome: string;
  descricao: string;
  palavras?: string[];
  indisponivel?: string;
  etiqueta?: Parte[];
  submenu?: boolean;
  /** Tela que o item abre (ou 'sair'). */
  destino: Tela | 'sair' | 'init';
}

export interface Grupo {
  id: string;
  titulo: string;
  palavras?: string[];
  itens: ItemMenu[];
}

export interface Menu {
  titulo: string;
  grupos: Grupo[];
  soltos: ItemMenu[];
}

/** "▶ 1 executando · ⚑ 1 aguardando" */
export function resumoDosLoops(projeto: Projeto): Parte[] | undefined {
  const status = listarLoops(projeto).map((l) => statusEfetivo(projeto, l));
  const partes: Parte[] = [];
  const exec = status.filter((s) => s === 'executando').length;
  const agu = status.filter((s) => s === 'aguardando').length;
  const fal = status.filter((s) => s === 'falhou').length;
  if (exec) partes.push({ texto: `▶ ${exec} executando`, cor: 'cyan' });
  if (agu) partes.push({ texto: `⚑ ${agu} aguardando`, cor: 'magenta' });
  if (fal) partes.push({ texto: `✖ ${fal} falhou`, cor: 'red' });
  return partes.length ? partes : undefined;
}

const SEM_ESTEIRA = 'configure a esteira em .aikit/config.json';

function itemExtra(item: ItemExtra, trilha: string[]): ItemMenu {
  const temItens = !!item.itens?.length;
  return {
    id: item.id,
    nome: item.nome,
    descricao: item.descricao,
    palavras: item.palavras,
    indisponivel: item.indisponivel ?? (!item.comando && !temItens ? 'sem comando no config' : undefined),
    etiqueta: item.etiqueta ? [{ texto: item.etiqueta.texto, cor: item.etiqueta.cor }] : undefined,
    submenu: temItens,
    destino: temItens
      ? { tipo: 'menu', submenu: [...trilha.slice(1), item.id].join('/') }
      : { tipo: 'comando', titulo: item.nome, comando: item.comando ?? '', trilha: [...trilha, item.nome] },
  };
}

/** Itens de config.menu por caminho de ids ("migracoes" ou "grupo/item"). */
function acharSubmenu(projeto: Projeto, caminho: string): { item: ItemExtra; trilha: string[] } | undefined {
  const ids = caminho.split('/');
  let itens = (lerConfig(projeto).menu ?? []).flatMap((g) => g.itens);
  let atual: ItemExtra | undefined;
  const trilha = ['Menu principal'];
  for (const id of ids) {
    atual = itens.find((i) => i.id === id);
    if (!atual) return undefined;
    trilha.push(atual.nome);
    itens = atual.itens ?? [];
  }
  return atual ? { item: atual, trilha } : undefined;
}

export function montarMenu(projeto: Projeto, submenu?: string): Menu {
  if (submenu) {
    const achado = acharSubmenu(projeto, submenu);
    const itens = (achado?.item.itens ?? []).map((i) => itemExtra(i, achado?.trilha ?? []));
    return {
      titulo: achado?.trilha.slice(1).join(' › ') ?? submenu,
      grupos: [{ id: submenu, titulo: achado?.item.nome ?? submenu, itens }],
      soltos: [{ id: 'voltar', nome: '‹ voltar', descricao: 'Volta ao menu anterior', destino: 'sair' }],
    };
  }
  const config = lerConfig(projeto);
  const temConfig = fs.existsSync(arquivoDeConfig(projeto));
  const grupos: Grupo[] = [
    {
      id: 'desenvolvimento',
      titulo: 'Desenvolvimento',
      palavras: ['dev', 'ia', 'claude', 'grafo'],
      itens: [
        {
          id: 'novo-loop',
          nome: 'novo loop',
          descricao: 'Cria um loop a partir de um objetivo ou de specs prontas',
          palavras: ['criar', 'plano', 'specs', 'objetivo'],
          destino: { tipo: 'novoLoop' },
        },
        {
          id: 'loops',
          nome: 'loops',
          descricao: 'Acompanha, retoma e inspeciona loops',
          palavras: ['grafo', 'fases', 'etapas', 'executando'],
          etiqueta: resumoDosLoops(projeto),
          destino: { tipo: 'loops' },
        },
        {
          id: 'memoria',
          nome: 'memória do projeto',
          descricao: 'Skills ("como fazemos aqui") e aprendizados dos loops; gera e consolida',
          palavras: ['skills', 'memoria', 'aprendizados', 'convencoes'],
          etiqueta: [{ texto: `${listarSkills(projeto.raiz).length} skill(s)`, cor: 'gray' }],
          destino: { tipo: 'memoria' },
        },
      ],
    },
  ];
  const estagios = config.esteira?.estagios ?? [];
  const tipo = (t: TipoDeTeste): ItemMenu => {
    const doTipo = estagios.filter((e) => e.tipo === t);
    return {
      id: `testes-${t}`,
      nome: `testes ${NOME_DO_TIPO[t]}`,
      descricao: doTipo.length ? `Roda ${doTipo.flatMap((e) => e.suites.map((x) => x.nome)).join(', ')}` : `Nenhum estágio ${NOME_DO_TIPO[t]} na esteira`,
      palavras: ['teste', t],
      indisponivel: doTipo.length ? undefined : SEM_ESTEIRA,
      destino: { tipo: 'testes', tipos: [t] },
    };
  };
  grupos.push({
    id: 'testes',
    titulo: 'Testes',
    palavras: ['teste', 'esteira', 'suite'],
    itens: [
      {
        id: 'esteira',
        nome: 'esteira de testes',
        descricao: estagios.length ? estagios.map((e) => e.nome).join(' → ') : 'Unitários → funcionais → integrados',
        palavras: ['completa', 'todos', 'pipeline'],
        indisponivel: estagios.length ? undefined : SEM_ESTEIRA,
        destino: { tipo: 'testes' },
      },
      ...TIPOS_DE_TESTE.map(tipo),
      {
        id: 'historico-testes',
        nome: 'histórico',
        descricao: 'Últimas execuções da esteira, manuais e dos loops',
        palavras: ['historico', 'execucoes'],
        destino: { tipo: 'historicoDeTestes' },
      },
    ],
  });

  for (const g of config.menu ?? []) grupos.push({ id: g.grupo, titulo: g.grupo, itens: g.itens.map((i) => itemExtra(i, ['Menu principal'])) });

  grupos.push({
    id: 'config',
    titulo: 'Configuração',
    palavras: ['config'],
    itens: [
      {
        id: 'agente',
        nome: 'agente de IA',
        descricao: 'Escolhe o agente (Claude Code, Codex ou Copilot) e o modelo desta máquina',
        palavras: ['claude', 'codex', 'copilot', 'modelo', 'llm', 'ia'],
        etiqueta: [{ texto: `${AGENTES[agentePadrao()].nome}${modeloPreferido(agentePadrao()) ? ` · ${modeloPreferido(agentePadrao())}` : ''}`, cor: 'cyan' }],
        destino: { tipo: 'agente' },
      },
      { id: 'status', nome: 'status', descricao: 'Confere ferramentas, repositório e configuração', palavras: ['doctor', 'saude'], destino: { tipo: 'status' } },
      ...(temConfig
        ? []
        : [{ id: 'init', nome: 'criar config', descricao: 'Cria .aikit/config.json com a esteira de testes detectada no projeto', palavras: ['init', 'exemplo'], destino: 'init' as const }]),
    ],
  });
  return {
    titulo: 'Menu principal',
    grupos,
    soltos: [{ id: 'sair', nome: 'sair', descricao: 'Fecha a ferramenta', destino: 'sair' }],
  };
}
