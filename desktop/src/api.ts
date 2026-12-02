/**
 * O contrato entre as telas (renderer) e o processo principal. As telas não
 * tocam no disco nem em processos: pedem tudo por aqui (window.aikit).
 */
import type { IdAgente } from '../../core/src/agentes/agentes.js';
import type { AgenteNaMaquina } from '../../core/src/agentes/preferencias.js';
import type { EstagioDeTeste, TipoDeTeste } from '../../core/src/config.js';
import type { Garantias } from '../../core/src/loops/controle.js';
import type { Skill } from '../../core/src/memoria/skills.js';
import type { RegistroDeTeste } from '../../core/src/esteira/execucao.js';
import type { Cenario, Comparacao, Relatorio } from '../../core/src/avaliacao/avaliacao.js';
import type { OperacaoDoPlano } from '../../core/src/loops/edicao.js';
import type { Limite } from '../../core/src/loops/orcamento.js';
import type { Agora, Evento, Loop, Orcamento, StatusLoop } from '../../core/src/loops/tipos.js';
import type { Checagem } from '../../core/src/status.js';

export interface InfoDoProjeto {
  raiz: string;
  /** A raiz com ~ no lugar da pasta do usuário. */
  raizCurta: string;
  git: boolean;
  branch: string;
  /** `['.']` num projeto comum; as subpastas numa pasta com vários repositórios. */
  repositorios: string[];
  versao: string;
  temConfig: boolean;
  /** Um projeto foi escolhido (senão, a janela começa na tela Projetos). */
  escolhido: boolean;
  skills: number;
  loops: number;
  /** Preço do token de cada agente nesta máquina (dólares por 1 milhão de tokens). */
  precos: Partial<Record<IdAgente, number>>;
  /** Cotação do dólar (R$ por US$ 1) nesta máquina; sem valor, o gasto fica em dólares. */
  cotacao?: number;
  /** Os valores já preenchidos e a data em que foram consultados. */
  referenciaDosValores: { cotacao: number; precos: Partial<Record<IdAgente, number>>; data: string };
}

export type { ProjetoRecente } from '../../core/src/recentes.js';

export interface ResumoDoLoop {
  loop: Loop;
  status: StatusLoop;
}

export interface EstadoDoLoop {
  loop: Loop;
  status: StatusLoop;
  agora?: Agora;
  /** Há um pedido de pausa esperando o fim do passo. */
  pausaPedida: boolean;
  /** Motivos que impedem iniciar (vazio = pode iniciar). */
  impedimentos: string[];
  /** Os limites do orçamento, com o quanto foi usado. */
  orcamento: Limite[];
  /** Limites que o agente do loop não informa (nunca seriam atingidos). */
  orcamentoSemMedida: string[];
  /** Por que cada etapa travada não pode ser editada (número → motivo). */
  travas: Record<number, string>;
}

export type AcaoDoLoop = 'iniciar' | 'pausar' | 'parar' | 'aprovar' | 'descartar' | 'aprovarFase';

export interface Resposta<T = undefined> {
  ok: boolean;
  erro?: string;
  valor?: T;
}

/** Os agentes desta máquina, o catálogo de modelos e a preferência atual. */
export interface InfoDosAgentes {
  agentes: (AgenteNaMaquina & { modelos: { id: string; descricao: string }[]; informaCusto: boolean })[];
  /** O agente que vale quando nada é escolhido. */
  padrao: IdAgente;
  /** Modelo preferido de cada agente (vazio = padrão do agente). */
  modelos: Partial<Record<IdAgente, string>>;
  arquivo: string;
}

/** A memória do projeto: skills e aprendizados dos loops. */
export interface InfoDaMemoria {
  /** Onde as skills geradas são escritas (depende do agente preferido). */
  pasta: string;
  /** O contexto que o projeto já oferece aos agentes; `vazio`: nada (comum em projetos antigos). */
  contexto: { instrucoes: string[]; readme: boolean; skills: number; vazio: boolean };
  skills: Skill[];
  aprendizados: { loop: string; arquivo: string; linhas: string[] }[];
}

/** A avaliação do próprio aikit: cenários de referência e relatórios. */
export interface InfoDaAvaliacao {
  cenarios: Cenario[];
  /** Os relatórios, do mais novo para o mais antigo, com a comparação com o anterior comparável. */
  relatorios: (Relatorio & { comparacao?: { anterior: string; promptsIguais: boolean; itens: Comparacao[] } })[];
  /** O agente preferido aponta para o agente falso (não gasta nada). */
  falso: boolean;
  agente: string;
}

export interface ApiAikit {
  projeto(): Promise<InfoDoProjeto>;
  listarLoops(): Promise<ResumoDoLoop[]>;
  lerLoop(nome: string): Promise<EstadoDoLoop | null>;
  /** Os eventos a partir da posição `desde` (para ler o log aos poucos). */
  eventos(nome: string, desde: number): Promise<{ eventos: Evento[]; total: number }>;
  acao(nome: string, acao: AcaoDoLoop): Promise<Resposta>;
  escolherPasta(): Promise<string | null>;
  criarDeSpecs(nome: string, pasta: string, agente: IdAgente, modelo: string, garantias: Garantias): Promise<Resposta>;
  /** Planeja um loop com o Claude (só leitura); as linhas chegam por `aoPlanejar`. */
  planejar(nome: string, objetivo: string, agente: IdAgente, modelo: string, garantias: Garantias): Promise<Resposta>;
  aoPlanejar(ouvinte: (linha: string) => void): () => void;
  esteira(): Promise<EstagioDeTeste[]>;
  execucoes(): Promise<RegistroDeTeste[]>;
  execucao(id: string): Promise<RegistroDeTeste | null>;
  /** Roda a esteira (vazio = completa) e devolve o id da execução. */
  rodarTestes(tipos: TipoDeTeste[]): Promise<Resposta<string>>;
  cancelarTestes(): Promise<void>;
  lerArquivo(relativo: string): Promise<string>;
  abrirNoSistema(relativo: string): Promise<void>;
  /** Cria o .aikit/config.json com a esteira detectada no projeto (ou o exemplo); devolve o que foi feito. */
  criarConfigExemplo(): Promise<Resposta<string>>;
  projetosRecentes(): Promise<(import('../../core/src/recentes.js').ProjetoRecente & { atual: boolean })[]>;
  /** Abre o explorador de pastas; devolve true se um projeto foi escolhido. */
  escolherProjeto(): Promise<Resposta<boolean>>;
  trocarProjeto(raiz: string): Promise<Resposta>;
  esquecerProjeto(raiz: string): Promise<Resposta>;
  status(): Promise<Checagem[]>;
  agentes(): Promise<InfoDosAgentes>;
  preferir(agente: IdAgente, modelo: string): Promise<Resposta>;
  /** Preço do token de um agente (dólares por 1 milhão); 0 remove. */
  definirPrecoDoToken(agente: IdAgente, valor: number): Promise<Resposta>;
  /** Cotação do dólar (R$ por US$ 1); 0 remove. */
  definirCotacao(valor: number): Promise<Resposta>;
  trocarAgente(nome: string, agente: IdAgente, modelo: string): Promise<Resposta>;
  /** Edita o plano de um loop parado; devolve a descrição da mudança. */
  editarPlano(nome: string, operacao: OperacaoDoPlano): Promise<Resposta<string>>;
  /** Pede ajustes na fase que espera aprovação: o texto vira uma etapa nova no fim dela. */
  pedirAjustes(nome: string, texto: string): Promise<Resposta>;
  /** Define os limites (número), remove (null) ou mantém (ausente). */
  definirOrcamento(nome: string, orcamento: Partial<Record<keyof Orcamento, number | null>>): Promise<Resposta>;
  avaliacao(): Promise<InfoDaAvaliacao>;
  /** Roda a avaliação no CLI sem tela; as linhas chegam por `aoAvaliar`. */
  avaliar(cenarios: string[], repeticoes: number): Promise<Resposta>;
  aoAvaliar(ouvinte: (linha: string) => void): () => void;
  memoria(): Promise<InfoDaMemoria>;
  /** Gera as skills ou consolida os aprendizados (CLI sem tela); as linhas chegam por `aoMemoria`. */
  rodarMemoria(acao: 'gerar' | 'consolidar'): Promise<Resposta>;
  aoMemoria(ouvinte: (linha: string) => void): () => void;
}

export const CANAIS = {
  projeto: 'aikit:projeto',
  listarLoops: 'aikit:listarLoops',
  lerLoop: 'aikit:lerLoop',
  eventos: 'aikit:eventos',
  acao: 'aikit:acao',
  escolherPasta: 'aikit:escolherPasta',
  criarDeSpecs: 'aikit:criarDeSpecs',
  planejar: 'aikit:planejar',
  linhaDoPlanejamento: 'aikit:linhaDoPlanejamento',
  esteira: 'aikit:esteira',
  execucoes: 'aikit:execucoes',
  execucao: 'aikit:execucao',
  rodarTestes: 'aikit:rodarTestes',
  cancelarTestes: 'aikit:cancelarTestes',
  lerArquivo: 'aikit:lerArquivo',
  abrirNoSistema: 'aikit:abrirNoSistema',
  criarConfigExemplo: 'aikit:criarConfigExemplo',
  projetosRecentes: 'aikit:projetosRecentes',
  escolherProjeto: 'aikit:escolherProjeto',
  trocarProjeto: 'aikit:trocarProjeto',
  esquecerProjeto: 'aikit:esquecerProjeto',
  status: 'aikit:status',
  agentes: 'aikit:agentes',
  preferir: 'aikit:preferir',
  definirPrecoDoToken: 'aikit:definirPrecoDoToken',
  definirCotacao: 'aikit:definirCotacao',
  trocarAgente: 'aikit:trocarAgente',
  definirOrcamento: 'aikit:definirOrcamento',
  pedirAjustes: 'aikit:pedirAjustes',
  editarPlano: 'aikit:editarPlano',
  avaliacao: 'aikit:avaliacao',
  avaliar: 'aikit:avaliar',
  linhaDaAvaliacao: 'aikit:linhaDaAvaliacao',
  memoria: 'aikit:memoria',
  rodarMemoria: 'aikit:rodarMemoria',
  linhaDaMemoria: 'aikit:linhaDaMemoria',
} as const;
