import fs from 'node:fs';
import path from 'node:path';
import type { Projeto } from './projeto.js';
import { gravarJson, lerJson } from './util/arquivos.js';

/** Os três tipos de teste da esteira, na ordem em que costumam rodar. */
export type TipoDeTeste = 'unitario' | 'funcional' | 'integrado';

export const TIPOS_DE_TESTE: TipoDeTeste[] = ['unitario', 'funcional', 'integrado'];

export const NOME_DO_TIPO: Record<TipoDeTeste, string> = {
  unitario: 'unitários',
  funcional: 'funcionais',
  integrado: 'integrados',
};

/** Uma suíte: um comando que roda um conjunto de testes. */
export interface SuiteDeTeste {
  id: string;
  nome: string;
  /** Linha de comando, rodada no shell. */
  comando: string;
  /** Pasta de trabalho, relativa à raiz (padrão: a raiz). */
  pasta?: string;
  /** Falha vira aviso e a esteira segue. */
  opcional?: boolean;
}

/** Um estágio da esteira: as suítes de um tipo de teste. */
export interface EstagioDeTeste {
  id: string;
  nome: string;
  tipo: TipoDeTeste;
  /** As suítes do estágio rodam juntas. */
  paralelo?: boolean;
  /** Prepara o ambiente antes das suítes (ex.: `docker compose up -d`). Se falhar, o estágio falha. */
  antes?: string;
  /** Desfaz o ambiente depois das suítes. Roda sempre, mesmo com falha. */
  depois?: string;
  suites: SuiteDeTeste[];
}

export interface ItemExtra {
  id: string;
  nome: string;
  descricao: string;
  /** Linha de comando (roda na raiz, no shell). Sem comando e sem itens, o item fica indisponível. */
  comando?: string;
  palavras?: string[];
  /** Itens de um submenu (o item abre outra tela com a trilha "Menu principal › nome"). */
  itens?: ItemExtra[];
  /** Etiqueta à direita: "✔ executado" (green), "pendente" (yellow). */
  etiqueta?: { texto: string; cor?: string };
  /** Motivo de o item estar indisponível. */
  indisponivel?: string;
}

/** O que nenhum agente pode fazer neste projeto, além dos bloqueios padrão do aikit. */
export interface Seguranca {
  /** Prefixos de comando proibidos (ex.: "psql", "kubectl", "./deploy.sh"). */
  comandos?: string[];
  /** Arquivos que o agente não pode ler nem editar (ex.: "config/producao.yml"). */
  arquivos?: string[];
  /** Endereços que o agente não pode acessar (ex.: "api.minhaempresa.com.br"). */
  urls?: string[];
}

export interface ConfigAikit {
  esteira?: { estagios: EstagioDeTeste[] };
  seguranca?: Seguranca;
  menu?: { grupo: string; itens: ItemExtra[] }[];
}

export const arquivoDeConfig = (projeto: Projeto) => path.join(projeto.aikit, 'config.json');

export function lerConfig(projeto: Projeto): ConfigAikit {
  return lerJson<ConfigAikit>(arquivoDeConfig(projeto)) ?? {};
}

/** Os estágios da esteira, só dos tipos pedidos (vazio = todos). */
export function estagiosDaEsteira(config: ConfigAikit, tipos: TipoDeTeste[] = []): EstagioDeTeste[] {
  return (config.esteira?.estagios ?? []).filter((e) => !tipos.length || tipos.includes(e.tipo));
}

/** Lê "unitario,funcional" (ou "unitarios", "funcionais"…) como lista de tipos. */
export function lerTipos(texto: string | undefined): TipoDeTeste[] {
  if (!texto) return [];
  return texto
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .map((t) => {
      const tipo = TIPOS_DE_TESTE.find((x) => t.startsWith(x.slice(0, 5)));
      if (!tipo) throw new Error(`tipo de teste desconhecido: ${t} (use ${TIPOS_DE_TESTE.join(', ')})`);
      return tipo;
    });
}

/** Um config.json de exemplo, com comandos inofensivos, para experimentar a esteira. */
export const CONFIG_EXEMPLO: ConfigAikit = {
  esteira: {
    estagios: [
      {
        id: 'unitarios',
        nome: 'Unitários',
        tipo: 'unitario',
        paralelo: true,
        suites: [
          { id: 'backend', nome: 'backend', comando: 'for i in 1 2 3; do echo "backend: $i/3 ok"; sleep 1; done' },
          { id: 'frontend', nome: 'frontend', comando: 'for i in 1 2; do echo "frontend: $i/2 ok"; sleep 1; done' },
        ],
      },
      {
        id: 'funcionais',
        nome: 'Funcionais',
        tipo: 'funcional',
        suites: [{ id: 'api', nome: 'API', comando: 'echo "warning: 1 teste lento"; sleep 1; echo "8 cenários ok"' }],
      },
      {
        id: 'integrados',
        nome: 'Integrados',
        tipo: 'integrado',
        antes: 'echo "subindo o banco de testes"; sleep 1',
        depois: 'echo "derrubando o banco de testes"',
        suites: [{ id: 'banco', nome: 'banco real', comando: 'sleep 1; echo "5 testes integrados ok"' }],
      },
    ],
  },
  menu: [
    {
      grupo: 'Dados',
      itens: [
        {
          id: 'migracoes',
          nome: 'migrações',
          descricao: 'Migrações do banco local',
          palavras: ['banco', 'db'],
          etiqueta: { texto: '1 pendente', cor: 'yellow' },
          itens: [
            {
              id: 'mig-001',
              nome: '001 categorias',
              descricao: 'Cria as categorias padrão',
              comando: 'echo "001 já executada"',
              etiqueta: { texto: '✔ executado', cor: 'green' },
            },
            {
              id: 'mig-002',
              nome: '002 saldo inicial',
              descricao: 'Recalcula o saldo inicial das contas',
              comando: 'for i in 1 2 3; do echo "recalculando lote $i/3"; sleep 1; done',
              etiqueta: { texto: 'pendente', cor: 'yellow' },
            },
          ],
        },
      ],
    },
  ],
};

export function criarConfigExemplo(projeto: Projeto): boolean {
  const arquivo = arquivoDeConfig(projeto);
  if (fs.existsSync(arquivo)) return false;
  gravarJson(arquivo, CONFIG_EXEMPLO);
  return true;
}

/**
 * Cria o .aikit/config.json de um projeto: com a esteira detectada (npm, Maven,
 * Gradle, pytest…), ou o exemplo quando nada é reconhecido.
 */
export async function criarConfigDoProjeto(projeto: Projeto): Promise<{ criado: boolean; origem: 'deteccao' | 'exemplo'; descricao: string }> {
  if (fs.existsSync(arquivoDeConfig(projeto))) return { criado: false, origem: 'deteccao', descricao: '.aikit/config.json já existe' };
  const { configSugerida } = await import('./deteccao.js');
  const { config, deteccoes } = configSugerida(projeto);
  if (config.esteira) {
    gravarJson(arquivoDeConfig(projeto), config);
    return { criado: true, origem: 'deteccao', descricao: `esteira detectada: ${deteccoes.map((d) => `${d.pasta === '.' ? '' : `${d.pasta}: `}${d.stack}`).join(' · ')}` };
  }
  gravarJson(arquivoDeConfig(projeto), CONFIG_EXEMPLO);
  return { criado: true, origem: 'exemplo', descricao: 'nada reconhecido: criado o exemplo (troque os comandos pelos do projeto)' };
}
