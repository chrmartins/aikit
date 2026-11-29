/**
 * Os agentes de IA que o aikit sabe dirigir, cada um pelo seu CLI sem tela:
 *
 *   claude   Claude Code     claude -p … --output-format stream-json
 *   codex    OpenAI Codex    codex exec --json …
 *   copilot  GitHub Copilot  copilot -p … --output-format json
 *
 * Cada definição sabe montar a linha de comando e ler o que o CLI escreve.
 * O resto do motor só conhece `ResultadoDaSessao`.
 */
import path from 'node:path';
import type { Seguranca } from '../config.js';
import { umaLinha } from '../util/formato.js';
import type { Atividade } from '../loops/tipos.js';

export type IdAgente = 'claude' | 'codex' | 'copilot';

export const IDS_DE_AGENTE: IdAgente[] = ['claude', 'codex', 'copilot'];

/** O que o motor precisa saber do fim de uma sessão, venha de qual agente vier. */
export interface ResultadoDaSessao {
  erro: boolean;
  /** A resposta final do agente (texto). */
  texto?: string;
  /** Custo em US$, quando o agente informa (só o Claude Code informa). */
  custo?: number;
  turnos?: number;
  /** Tokens de entrada + saída, quando o agente informa. */
  tokens?: number;
  /** Resposta estruturada já validada pelo agente (Claude Code com --json-schema). */
  estruturado?: unknown;
  /** Código HTTP do erro da API, quando houver (limite de uso, autenticação). */
  status?: number | null;
  /** Requisições premium gastas (GitHub Copilot). */
  premium?: number;
}

/** O que uma sessão pede ao agente. */
export interface PedidoDeSessao {
  prompt: string;
  /** Instruções fixas do loop (o prompt de sistema). */
  sistema?: string;
  tarefa: string;
  spec?: string;
  modelo?: string;
  /** Esquema JSON da resposta final, quando o passo precisa de uma resposta estruturada. */
  esquema?: object;
  raiz: string;
  /** Bloqueios do projeto (.aikit/config.json → seguranca), além dos padrão. */
  seguranca?: Seguranca;
}

/** Estado da leitura do stream, de uma linha para a outra. */
export interface Leitura {
  resultado?: ResultadoDaSessao;
  /** Último texto do agente (vira a resposta final quando o CLI não manda uma). */
  ultimoTexto?: string;
  /** Saída que não é JSON (alguns CLIs misturam texto e eventos). */
  textoSolto: string[];
  turnos: number;
  tokens: number;
  erros: string[];
  /** Código HTTP do último erro, quando o CLI informa. */
  status?: number;
}

export interface DefinicaoDeAgente {
  id: IdAgente;
  nome: string;
  /** Executável padrão, procurado no PATH. */
  binario: string;
  /** Variável de ambiente que troca o executável (o agente falso dos testes usa ela). */
  variavel: string;
  /** Modelos sugeridos na interface (qualquer outro nome também vale). */
  modelos: { id: string; descricao: string }[];
  /** Como instalar, para a tela de status. */
  instalar: string;
  /** Como fazer login, para quando a sessão falha por autenticação. */
  login: string;
  /** O agente informa o custo em US$. */
  informaCusto: boolean;
  argumentos(p: PedidoDeSessao): string[];
  lerLinha(linha: string, leitura: Leitura, raiz: string): Atividade[];
}

/** Comandos que o agente não pode rodar: quem versiona é o aikit, e nada de privilégios ou publicação. */
export const COMANDOS_PROIBIDOS = [
  'git commit',
  'git push',
  'git reset',
  'git checkout',
  'git switch',
  'git restore',
  'git stash',
  'git clean',
  'git rebase',
  'git branch',
  'git tag',
  'git remote',
  'npm install',
  'npm publish',
  'sudo',
  'rm -rf /',
  'rm -rf ~',
];

/** Arquivos de segredo que o agente não lê nem edita (o .env.example fica livre). */
export const ARQUIVOS_PROIBIDOS = ['.env', '.env.local', '.env.production', '.env.development', '*.pem', '*.key', 'id_rsa', 'id_ed25519', 'credentials.json'];

const comandosDe = (p: PedidoDeSessao) => [...COMANDOS_PROIBIDOS, ...(p.seguranca?.comandos ?? [])];
const arquivosDe = (p: PedidoDeSessao) => [...ARQUIVOS_PROIBIDOS, ...(p.seguranca?.arquivos ?? [])];
const urlsDe = (p: PedidoDeSessao) => p.seguranca?.urls ?? [];
/** "https://api.x.com/v1" → "api.x.com" (as regras de domínio querem só o host). */
const hostDe = (url: string) => url.replace(/^[a-z]+:\/\//i, '').split(/[/:?#]/)[0];

type Json = Record<string, unknown>;
const ehObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const semRaiz = (t: unknown, raiz: string) => String(t ?? '').split(`${raiz}${path.sep}`).join('');
const agora = () => Date.now();

function json(linha: string): Json | undefined {
  try {
    const v = JSON.parse(linha);
    return ehObjeto(v) ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Linha final que o agente falso dos testes usa; um agente real a ignora. */
const marcador = (p: PedidoDeSessao) => `[aikit] tarefa=${p.tarefa} spec=${p.spec ?? ''}`;

/**
 * Para os agentes sem prompt de sistema nem esquema de resposta: as instruções
 * do loop vão antes da tarefa, e o formato da resposta vai no fim.
 */
function promptCompleto(p: PedidoDeSessao): string {
  const partes: string[] = [];
  if (p.sistema) partes.push('<instrucoes-do-aikit>', p.sistema, '</instrucoes-do-aikit>', '');
  partes.push(p.prompt);
  partes.push('', `Nunca rode estes comandos (quem versiona é o aikit): ${comandosDe(p).map((c) => `\`${c}\``).join(', ')}.`);
  partes.push(`Nunca leia nem altere estes arquivos: ${arquivosDe(p).map((a) => `\`${a}\``).join(', ')}.`);
  if (urlsDe(p).length) partes.push(`Nunca acesse estes endereços, nem por comando: ${urlsDe(p).map((u) => `\`${u}\``).join(', ')}.`);
  if (p.esquema)
    partes.push(
      '',
      'Termine a resposta com um único bloco ```json``` que siga este esquema JSON (sem texto depois dele):',
      '```json',
      JSON.stringify(p.esquema),
      '```',
    );
  partes.push('', '(Escreva todas as mensagens em português.)', '', marcador(p));
  return partes.join('\n');
}

// ─── Claude Code ─────────────────────────────────────────────────────────────

const claude: DefinicaoDeAgente = {
  id: 'claude',
  nome: 'Claude Code',
  binario: 'claude',
  variavel: 'AIKIT_CLAUDE',
  modelos: [
    { id: 'opus', descricao: 'o mais capaz' },
    { id: 'sonnet', descricao: 'equilíbrio entre qualidade e custo' },
    { id: 'haiku', descricao: 'o mais rápido e barato' },
  ],
  instalar: 'https://claude.com/claude-code',
  login: 'rode `claude` e faça /login',
  informaCusto: true,
  argumentos(p) {
    const args = [
      '-p',
      `${p.prompt}\n\n(Escreva todas as mensagens em português.)\n\n${marcador(p)}`,
      '--output-format',
      'stream-json',
      '--verbose',
      '--dangerously-skip-permissions',
    ];
    if (p.sistema) args.push('--append-system-prompt', p.sistema);
    args.push(
      '--disallowedTools',
      ...comandosDe(p).map((c) => `Bash(${c}:*)`),
      ...arquivosDe(p).flatMap((a) => [`Read(**/${a})`, `Edit(**/${a})`]),
      ...urlsDe(p).map((u) => `WebFetch(domain:${hostDe(u)})`),
    );
    if (p.modelo) args.push('--model', p.modelo);
    if (p.esquema) args.push('--json-schema', JSON.stringify(p.esquema));
    return args;
  },
  lerLinha(linha, leitura, raiz) {
    const evento = json(linha);
    if (!evento) return [];
    if (evento.type === 'result') {
      leitura.resultado = {
        erro: evento.is_error === true,
        texto: typeof evento.result === 'string' ? evento.result : undefined,
        custo: typeof evento.total_cost_usd === 'number' ? evento.total_cost_usd : undefined,
        turnos: typeof evento.num_turns === 'number' ? evento.num_turns : undefined,
        estruturado: evento.structured_output,
        status: typeof evento.api_error_status === 'number' ? evento.api_error_status : null,
      };
      return [];
    }
    const mensagem = evento.message;
    if (evento.type !== 'assistant' || !ehObjeto(mensagem) || !Array.isArray(mensagem.content)) return [];
    const atividades: Atividade[] = [];
    for (const c of mensagem.content.filter(ehObjeto)) {
      if (c.type === 'tool_use') {
        if (c.name === 'TodoWrite' || c.name === 'StructuredOutput') continue;
        const e = ehObjeto(c.input) ? c.input : {};
        const alvo = e.command ?? e.file_path ?? e.pattern ?? e.path ?? e.description ?? e.url ?? '';
        atividades.push({ em: agora(), tipo: 'ferramenta', ferramenta: String(c.name), texto: umaLinha(semRaiz(alvo, raiz), 160) });
      } else if (c.type === 'text' && typeof c.text === 'string' && c.text.trim()) {
        leitura.ultimoTexto = c.text;
        atividades.push({ em: agora(), tipo: 'texto', texto: umaLinha(semRaiz(c.text, raiz), 400) });
      }
    }
    return atividades;
  },
};

// ─── OpenAI Codex ────────────────────────────────────────────────────────────

const codex: DefinicaoDeAgente = {
  id: 'codex',
  nome: 'OpenAI Codex',
  binario: 'codex',
  variavel: 'AIKIT_CODEX',
  modelos: [],
  instalar: 'npm install -g @openai/codex',
  login: 'rode `codex login`',
  informaCusto: false,
  argumentos(p) {
    // workspace-write com rede: o agente edita o projeto e baixa dependências, mas não sai da pasta
    const args = ['exec', '--json', '--skip-git-repo-check', '--sandbox', 'workspace-write', '-c', 'sandbox_workspace_write.network_access=true', '-C', p.raiz];
    if (p.modelo) args.push('--model', p.modelo);
    args.push(promptCompleto(p));
    return args;
  },
  lerLinha(linha, leitura, raiz) {
    const evento = json(linha);
    if (!evento) {
      if (linha.trim()) leitura.textoSolto.push(linha);
      return [];
    }
    const item = ehObjeto(evento.item) ? evento.item : undefined;
    if (evento.type === 'turn.completed') {
      leitura.turnos++;
      const uso = ehObjeto(evento.usage) ? evento.usage : {};
      leitura.tokens += Number(uso.input_tokens ?? 0) + Number(uso.output_tokens ?? 0);
      return [];
    }
    if (evento.type === 'turn.failed' || evento.type === 'error') {
      const erro = ehObjeto(evento.error) ? evento.error.message : evento.message;
      leitura.erros.push(String(erro ?? JSON.stringify(evento)));
      return [];
    }
    if (!item) return [];
    // o comando aparece ao começar; o resto, ao terminar
    if (item.type === 'command_execution')
      return evento.type === 'item.started' ? [{ em: agora(), tipo: 'ferramenta', ferramenta: 'Bash', texto: umaLinha(semRaiz(item.command, raiz), 160) }] : [];
    if (evento.type !== 'item.completed') return [];
    if (item.type === 'agent_message' && typeof item.text === 'string') {
      leitura.ultimoTexto = item.text;
      return [{ em: agora(), tipo: 'texto', texto: umaLinha(semRaiz(item.text, raiz), 400) }];
    }
    if (item.type === 'file_change') {
      const mudancas = Array.isArray(item.changes) ? item.changes.filter(ehObjeto) : [];
      return mudancas.map((m) => ({ em: agora(), tipo: 'ferramenta' as const, ferramenta: 'Edit', texto: umaLinha(semRaiz(m.path, raiz), 160) }));
    }
    if (item.type === 'mcp_tool_call') return [{ em: agora(), tipo: 'ferramenta', ferramenta: String(item.tool ?? 'MCP'), texto: umaLinha(String(item.server ?? ''), 160) }];
    if (item.type === 'web_search') return [{ em: agora(), tipo: 'ferramenta', ferramenta: 'WebSearch', texto: umaLinha(String(item.query ?? ''), 160) }];
    return [];
  },
};

// ─── GitHub Copilot ──────────────────────────────────────────────────────────

/**
 * `copilot -p --output-format json` escreve um evento por linha, no envelope
 * `{ type, data, id, timestamp, parentId, ephemeral? }` (os mesmos eventos de
 * sessão do SDK do Copilot), e termina com `{ type: "result", exitCode, usage }`.
 * Conferido na saída real do CLI 1.0.117 e nos tipos do @github/copilot-sdk.
 */
const FERRAMENTAS_INTERNAS_DO_COPILOT = new Set(['report_intent', 'task_complete', 'update_todo', 'think']);

const copilot: DefinicaoDeAgente = {
  id: 'copilot',
  nome: 'GitHub Copilot',
  binario: 'copilot',
  variavel: 'AIKIT_COPILOT',
  modelos: [
    { id: 'auto', descricao: 'o Copilot escolhe' },
    { id: 'claude-sonnet-5.5', descricao: 'Claude Sonnet' },
    { id: 'claude-haiku-5.5', descricao: 'Claude Haiku' },
    { id: 'gpt-5.3-codex', descricao: 'GPT Codex' },
  ],
  instalar: 'npm install -g @github/copilot',
  login: 'rode `copilot login`',
  informaCusto: false,
  argumentos(p) {
    const args = ['-p', promptCompleto(p), '--allow-all-tools', '--no-ask-user', '--no-color', '--no-auto-update', '--output-format', 'json'];
    const negar = [
      ...comandosDe(p).map((c) => `shell(${c}:*)`),
      // o Copilot não aceita curinga em caminho: só os nomes exatos
      ...arquivosDe(p).filter((a) => !a.includes('*')).flatMap((a) => [`read(${a})`, `write(${a})`]),
    ];
    args.push(`--deny-tool=${negar.join(',')}`);
    for (const u of urlsDe(p)) args.push(`--deny-url=${u}`);
    if (p.modelo) args.push('--model', p.modelo);
    return args;
  },
  lerLinha(linha, leitura, raiz) {
    const evento = json(linha);
    if (!evento) return [];
    const dados = ehObjeto(evento.data) ? evento.data : {};
    switch (evento.type) {
      case 'assistant.turn_start':
        leitura.turnos++;
        return [];
      case 'assistant.message': {
        const texto = typeof dados.content === 'string' ? dados.content : '';
        if (!texto.trim()) return [];
        leitura.ultimoTexto = texto;
        return [{ em: agora(), tipo: 'texto', texto: umaLinha(semRaiz(texto, raiz), 400) }];
      }
      case 'tool.execution_start': {
        const nome = String(dados.mcpToolName ?? dados.toolName ?? 'ferramenta');
        if (FERRAMENTAS_INTERNAS_DO_COPILOT.has(nome)) return [];
        const a = ehObjeto(dados.arguments) ? dados.arguments : {};
        const alvo = a.command ?? a.path ?? a.file_path ?? a.pattern ?? a.url ?? a.query ?? a.description ?? '';
        return [{ em: agora(), tipo: 'ferramenta', ferramenta: nome, texto: umaLinha(semRaiz(alvo, raiz), 160) }];
      }
      case 'assistant.usage':
        leitura.tokens += Number(dados.inputTokens ?? 0) + Number(dados.outputTokens ?? 0);
        return [];
      case 'session.error':
        // errorType: authentication, authorization, policy, quota, rate_limit, context_limit, query…
        leitura.erros.push(`${String(dados.message ?? 'erro do Copilot')}${dados.errorCode ? ` (${String(dados.errorCode)})` : ''}`);
        if (typeof dados.statusCode === 'number') leitura.status = dados.statusCode;
        return [];
      case 'result': {
        const uso = ehObjeto(evento.usage) ? evento.usage : {};
        const codigo = Number(evento.exitCode ?? 0);
        const erro = codigo !== 0 || (leitura.erros.length > 0 && !leitura.ultimoTexto);
        leitura.resultado = {
          erro,
          texto: erro && leitura.erros.length ? leitura.erros.join(' ') : leitura.ultimoTexto,
          turnos: leitura.turnos || undefined,
          tokens: leitura.tokens || undefined,
          premium: typeof uso.premiumRequests === 'number' ? uso.premiumRequests : undefined,
          status: leitura.status ?? null,
        };
        return [];
      }
      default:
        return [];
    }
  },
};

export const AGENTES: Record<IdAgente, DefinicaoDeAgente> = { claude, codex, copilot };

export const ehIdDeAgente = (v: unknown): v is IdAgente => typeof v === 'string' && (IDS_DE_AGENTE as string[]).includes(v);

/** O fim da leitura: o resultado que o CLI mandou, ou o montado com o que foi lido. */
export function concluirLeitura(leitura: Leitura, codigo: number | null): ResultadoDaSessao {
  if (leitura.resultado) return leitura.resultado;
  const texto = leitura.ultimoTexto ?? (leitura.textoSolto.join('\n') || undefined);
  // um evento de erro seguido de resposta final (ex.: reconexão) não derruba a sessão
  const erro = codigo !== 0 || (leitura.erros.length > 0 && !leitura.ultimoTexto);
  return {
    erro,
    texto: erro && leitura.erros.length ? leitura.erros.join(' ') : texto,
    turnos: leitura.turnos || undefined,
    tokens: leitura.tokens || undefined,
  };
}

export const novaLeitura = (): Leitura => ({ textoSolto: [], turnos: 0, tokens: 0, erros: [] });
