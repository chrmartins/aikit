import type { IdAgente } from '../agentes/agentes.js';
import type { TipoDeTeste } from '../config.js';
/** Versão do formato do loop.json (veja FORMATO.md na raiz do aikit). */
export const FORMATO = 1;

/**
 * - `rascunho`: plano gerado, ainda não aprovado;
 * - `pendente`: aprovado, nunca rodou;
 * - `executando`: com vigia vivo (sem vigia, vale como `interrompido`);
 * - `aguardando`: precisa de uma pessoa (`ultimaExecucao.oQueFazer` diz o quê);
 * - `pausado`, `falhou`, `interrompido`: parado no meio, continua do passo em que parou;
 * - `concluido`: todas as etapas entregues.
 */
export type StatusLoop =
  | 'rascunho'
  | 'pendente'
  | 'executando'
  | 'aguardando'
  | 'pausado'
  | 'falhou'
  | 'interrompido'
  | 'concluido';

export type Situacao = 'pendente' | 'rodando' | 'ok' | 'aviso' | 'falhou' | 'pulado';

export type IdPasso = 'propor' | 'partida' | 'commitProposta' | 'aplicar' | 'verificar' | 'revisar' | 'arquivar' | 'commitEntrega';

export const PASSOS: { id: IdPasso; nome: string }[] = [
  { id: 'propor', nome: 'Propor a spec' },
  { id: 'partida', nome: 'Verificar ponto de partida' },
  { id: 'commitProposta', nome: 'Commit da proposta' },
  { id: 'aplicar', nome: 'Aplicar a spec' },
  { id: 'verificar', nome: 'Verificar a mudança' },
  { id: 'revisar', nome: 'Revisar a entrega' },
  { id: 'arquivar', nome: 'Arquivar a spec' },
  { id: 'commitEntrega', nome: 'Commit da entrega' },
];

export const nomeDoPasso = (id: string) => PASSOS.find((p) => p.id === id)?.nome ?? id;

export interface Verificacao {
  id: string;
  rotulo: string;
  /** Comando completo, rodado no shell. Numa verificação de esteira, só descreve (`aikit testes --tipos=…`). */
  comando: string;
  /** Pasta de trabalho, relativa à raiz. */
  pasta: string;
  /** Roda os estágios destes tipos da esteira de testes (.aikit/config.json) em vez do comando. */
  esteira?: TipoDeTeste[];
}

export interface Limites {
  tentativasPorPasso: number;
  recuperacoesPorIteracao: number;
  correcoes: number;
  continuacoes: number;
  tarefasPorSessao: number;
  sessaoMin: number;
  sessaoOciosaMin: number;
  comandoMin: number;
  /** Etapas entregues por execução do vigia (0 = sem limite). */
  iteracoesPorExecucao: number;
  /** Rodadas de ajustes pedidos pela revisão, por etapa. */
  revisoes: number;
}

export const LIMITES_PADRAO: Limites = {
  tentativasPorPasso: 3,
  recuperacoesPorIteracao: 4,
  correcoes: 3,
  continuacoes: 2,
  tarefasPorSessao: 8,
  sessaoMin: 60,
  sessaoOciosaMin: 10,
  comandoMin: 15,
  iteracoesPorExecucao: 0,
  revisoes: 1,
};

export interface ConfigLoop {
  /** O agente de IA que roda as sessões (sem valor: Claude Code, como nos loops antigos). */
  agente?: IdAgente;
  /** O modelo do agente (vazio = o padrão do agente). */
  modelo?: string;
  escopo: string[];
  prefixoCommit: string;
  verificacoes: Verificacao[];
  regras: string;
  foraDoEscopo: string;
  antecipar: boolean;
  limites: Partial<Limites>;
  /**
   * As garantias de qualidade. Os loops novos nascem com elas ligadas; sem o
   * campo (loops antigos), ficam desligadas.
   */
  qualidade?: Qualidade;
  /** Branch em que o loop trabalha (os loops novos usam `aikit/<nome>`). Sem valor: a branch atual. */
  branch?: string;
  /** Limites de gasto: ao atingir um deles, o loop pausa. Sem valor: sem limite. */
  orcamento?: Orcamento;
  /** Ao fim de cada fase, o loop para e espera uma pessoa aprovar (ou pedir ajustes). */
  aprovarFases?: boolean;
}

export interface Orcamento {
  /** Custo em US$ (o Claude Code informa). */
  custo?: number;
  /** Horas de trabalho do loop (somadas entre as execuções). */
  horas?: number;
  /** Tokens de entrada + saída (Codex e Copilot informam). */
  tokens?: number;
  /** Requisições premium (o Copilot informa). */
  premium?: number;
}

export interface Qualidade {
  /** A spec precisa de critérios de aceite (dado / quando / então), cada um com uma tarefa de teste. */
  criterios: boolean;
  /** Uma sessão independente revisa a entrega contra a spec antes de arquivar. */
  revisar: boolean;
  /** Sem nenhum teste novo ou alterado, o Aplicar falha (desligado: só avisa). */
  exigirTestes: boolean;
}

export const QUALIDADE_PADRAO: Qualidade = { criterios: true, revisar: true, exigirTestes: false };

export interface ResumoPasso {
  id: string;
  situacao: Situacao;
  duracaoMs: number;
  custo: number;
  tentativas: number;
  detalhe?: string;
  recuperacoes?: Recuperacao[];
}

export interface Etapa {
  numero: number;
  titulo: string;
  assunto: string;
  descricao: string;
  /** Pasta da spec dentro de specs/: `NN-assunto`. */
  spec: string;
  specPronta: boolean;
  status: 'pendente' | 'entregue';
  commit?: string;
  duracaoMs?: number;
  custo?: number;
  entregueEm?: string;
  iteracao?: number;
  passos?: ResumoPasso[];
  /** Sessões do Claude da iteração que entregou a etapa. */
  sessoes?: Sessao[];
}

export interface Fase {
  nome: string;
  etapas: Etapa[];
}

export interface Recuperacao {
  numero: number;
  erro: string;
  causa?: string;
  oQueFez?: string;
  resolvida: boolean;
  precisaPessoa?: boolean;
  custo: number;
  em: string;
}

export interface PassoIteracao {
  id: IdPasso;
  situacao: Situacao;
  duracaoMs: number;
  custo: number;
  tentativas: number;
  detalhe?: string;
  recuperacoes?: Recuperacao[];
}

export interface Iteracao {
  numero: number;
  etapa: number;
  inicio: string;
  /** O HEAD no início (numa pasta com vários repositórios, o texto `api@abc1234 web@def5678`). */
  commitInicial: string;
  /** Numa pasta com vários repositórios: o HEAD de cada um no início, por pasta. */
  bases?: Record<string, string>;
  passoAtual: number;
  /** Quantos arquivos de teste o escopo tinha no início (nenhum pode sumir). */
  arquivosDeTeste?: number;
  /** Frase do commit da entrega, devolvida pelo propor. */
  titulo?: string;
  comparacao?: string;
  passos: PassoIteracao[];
}

export interface Totais {
  duracaoMs: number;
  custo: number;
  execucoes: number;
  iteracoes: number;
  entregues: number;
  sessoes: number;
  turnos: number;
  verificacoes: number;
  correcoes: number;
  recuperacoes: number;
  recuperacoesResolvidas: number;
  falhas: number;
  commits: number;
  /** Tokens informados pelos agentes (Codex, Copilot). */
  tokens?: number;
  /** Requisições premium informadas (Copilot). */
  premium?: number;
}

export const totaisZerados = (): Totais => ({
  duracaoMs: 0,
  custo: 0,
  execucoes: 0,
  iteracoes: 0,
  entregues: 0,
  sessoes: 0,
  turnos: 0,
  verificacoes: 0,
  correcoes: 0,
  recuperacoes: 0,
  recuperacoesResolvidas: 0,
  falhas: 0,
  commits: 0,
});

export interface UltimaExecucao {
  inicio: string;
  fim?: string;
  desfecho?: StatusLoop;
  motivo?: string;
  oQueFazer?: string;
}

export interface Loop {
  formato: number;
  nome: string;
  titulo: string;
  criadoEm: string;
  status: StatusLoop;
  origem: 'objetivo' | 'specs';
  objetivo?: string;
  config: ConfigLoop;
  fases: Fase[];
  iteracao: Iteracao | null;
  totais: Totais;
  ultimaExecucao?: UltimaExecucao;
  /** A fase entregue que espera aprovação (com `config.aprovarFases`). */
  aprovacaoDeFase?: AprovacaoDeFase;
  /** As decisões sobre as fases: aprovada ou ajustes pedidos. */
  fasesAprovadas?: DecisaoDeFase[];
  /** As mudanças feitas no plano depois de criado. */
  historicoDoPlano?: { em: string; quem: string; descricao: string }[];
}

export interface AprovacaoDeFase {
  fase: string;
  /** Índice da fase em `fases`. */
  indice: number;
  desde: string;
  /** A fase que começa depois da aprovação. */
  proxima?: string;
  /** Os commits de entrega das etapas da fase. */
  commits: string[];
}

export interface DecisaoDeFase {
  fase: string;
  em: string;
  quem: string;
  decisao: 'aprovada' | 'ajustes';
  comentario?: string;
}

// ─── retrato ao vivo (.execucao/agora.json) ──────────────────────────────────

export interface Atividade {
  em: number;
  tipo: 'ferramenta' | 'texto';
  ferramenta?: string;
  texto: string;
}

export interface Sessao {
  rotulo: string;
  passo: string;
  tentativa: number;
  ok: boolean;
  custo: number;
  turnos: number;
  /** Tokens de entrada + saída, quando o agente informa (o Codex e o Copilot não informam custo). */
  tokens?: number;
  /** Requisições premium gastas (GitHub Copilot). */
  premium?: number;
  agente?: IdAgente;
  modelo?: string;
  duracaoMs: number;
  inicio: number;
  fim: number;
  erro?: string;
}

export interface Agora {
  pid: number;
  atualizadoEm: number;
  iteracao?: number;
  etapa?: number;
  passo?: number;
  passoDesde?: number;
  tarefas?: { feitas: number; total: number; atual?: string };
  atividades: Atividade[];
  sessoes: Sessao[];
  sessaoAtual?: { rotulo: string; passo: string; inicio: number; turnos: number };
  paralelo?: string;
  aviso?: string;
  espera?: string;
}

export type Nivel = 'info' | 'ok' | 'aviso' | 'erro' | 'passo' | 'claude' | 'comando' | 'saida';

export const NIVEIS: Nivel[] = ['info', 'ok', 'aviso', 'erro', 'passo', 'claude', 'comando', 'saida'];

export interface Evento {
  em: number;
  nivel: Nivel;
  texto: string;
  etapa?: number;
  passo?: string;
}

/** Pedidos da interface para o vigia (.execucao/controle.json). */
export interface Controle {
  pausar: boolean;
  parar: boolean;
  em?: number;
}
