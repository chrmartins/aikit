#!/usr/bin/env node
/**
 * Imita os três agentes sem gastar tokens, para testar o motor dos loops:
 * `claude -p` (stream-json), `codex exec --json` e `copilot -p --output-format json`.
 * O formato vem dos argumentos. Lê a linha `[aikit] tarefa=<tipo> spec=<pasta>`
 * do prompt, emite eventos plausíveis e faz o trabalho mínimo de cada tarefa.
 *
 *   AIKIT_CLAUDE=<aikit>/core/scripts/agente-falso.ts aikit
 *   AIKIT_CODEX=<aikit>/core/scripts/agente-falso.ts aikit     (idem AIKIT_COPILOT)
 *
 * Variáveis: AIKIT_FALSO_ATRASO (ms entre eventos, padrão 150),
 * AIKIT_FALSO_FALHAR (tipo de tarefa que sempre termina com erro).
 */
import fs from 'node:fs';
import path from 'node:path';

type Evento = Record<string, unknown>;
const args = process.argv.slice(2);
const formato: 'claude' | 'codex' | 'copilot' = args[0] === 'exec' ? 'codex' : args.includes('--allow-all-tools') ? 'copilot' : 'claude';
// as instruções do loop vêm antes da tarefa nos agentes sem prompt de sistema
const prompt = ((formato === 'codex' ? args[args.length - 1] : args[args.indexOf('-p') + 1]) ?? '').replace(/<instrucoes-do-aikit>[\s\S]*?<\/instrucoes-do-aikit>\s*/, '');
const meta = /\[aikit\] tarefa=(\S+) spec=(.*)$/m.exec(prompt);
const tarefa = meta?.[1] ?? 'desconhecida';
const spec = meta?.[2]?.trim() ?? '';
const atraso = Number(process.env.AIKIT_FALSO_ATRASO ?? 150);
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const emitir = (evento: Evento) => process.stdout.write(`${JSON.stringify(evento)}\n`);
/** O envelope dos eventos do Copilot CLI: { type, data, id, timestamp, parentId }. */
let ultimoId: string | null = null;
const copilotEvento = (type: string, data: Evento, extra: Evento = {}) => {
  const id = `ev-${process.pid}-${++id_copilot}`;
  emitir({ type, data, id, timestamp: new Date().toISOString(), parentId: ultimoId, ...extra });
  ultimoId = id;
};
let id_copilot = 0;
let turnos = 0;
let id = 0;

async function ferramenta(name: string, input: Record<string, string>) {
  turnos++;
  const toolId = `toolu_${++id}`;
  if (formato === 'claude') {
    emitir({ type: 'assistant', message: { content: [{ type: 'tool_use', id: toolId, name, input }] } });
    await espera(atraso);
    emitir({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: toolId, content: 'ok' }] } });
  } else if (formato === 'codex') {
    if (name === 'Write' || name === 'Edit') emitir({ type: 'item.completed', item: { id: `item_${id}`, type: 'file_change', changes: [{ path: input.file_path, kind: 'update' }], status: 'completed' } });
    else emitir({ type: 'item.started', item: { id: `item_${id}`, type: 'command_execution', command: input.command ?? `cat ${input.file_path ?? input.pattern}`, status: 'in_progress' } });
    await espera(atraso);
  } else {
    const nomes: Record<string, string> = { Read: 'view', Write: 'create', Edit: 'edit', Bash: 'bash', Glob: 'glob' };
    const args = input.file_path ? { path: input.file_path } : input;
    copilotEvento('tool.execution_start', { toolCallId: toolId, toolName: nomes[name] ?? name.toLowerCase(), arguments: args });
    await espera(atraso);
    copilotEvento('tool.execution_complete', { toolCallId: toolId, success: true, ...(input.file_path ? { fileEdits: [{ kind: 'edit', path: input.file_path }] } : {}) });
  }
}

async function texto(text: string) {
  turnos++;
  if (formato === 'claude') emitir({ type: 'assistant', message: { content: [{ type: 'text', text }] } });
  else if (formato === 'codex') emitir({ type: 'item.completed', item: { id: `item_${++id}`, type: 'agent_message', text } });
  else copilotEvento('assistant.message', { messageId: `msg-${++id}`, content: text, toolRequests: [] });
  await espera(atraso);
}

function fim(structured?: Evento, result = 'pronto') {
  if (formato === 'claude') {
    emitir({
      type: 'result',
      subtype: 'success',
      is_error: false,
      result,
      total_cost_usd: Math.round((0.05 + Math.random() * 0.4) * 100) / 100,
      num_turns: turnos,
      duration_ms: turnos * atraso,
      ...(structured ? { structured_output: structured } : {}),
    });
    return;
  }
  // sem esquema de resposta: a resposta estruturada vem num bloco json no fim do texto
  const final = structured ? `${result}\n\n\`\`\`json\n${JSON.stringify(structured)}\n\`\`\`` : result;
  if (formato === 'codex') {
    emitir({ type: 'item.completed', item: { id: `item_${++id}`, type: 'agent_message', text: final } });
    emitir({ type: 'turn.completed', usage: { input_tokens: 1200 * turnos, cached_input_tokens: 0, output_tokens: 90 * turnos, reasoning_output_tokens: 0 } });
  } else {
    copilotEvento('assistant.message', { messageId: `msg-${++id}`, content: final, toolRequests: [] });
    copilotEvento('assistant.usage', { model: 'claude-sonnet-5.5', inputTokens: 1500 * turnos, outputTokens: 120 * turnos }, { ephemeral: true });
    copilotEvento('assistant.turn_end', { turnId: '0' });
    emitir({ type: 'result', timestamp: new Date().toISOString(), sessionId: `falso-${process.pid}`, exitCode: 0, usage: { premiumRequests: 1, totalApiDurationMs: turnos * atraso, sessionDurationMs: turnos * atraso, codeChanges: { linesAdded: 0, linesRemoved: 0, filesModified: [] } } });
  }
}

const tarefasPadrao = (titulo: string) => `# Tarefas · ${titulo}

## 1. Base

- [ ] 1.1 Criar a estrutura inicial
- [ ] 1.2 Escrever os tipos
- [ ] 1.3 Implementar o núcleo

## 2. Acabamento

- [ ] 2.1 Cobrir com testes
- [ ] 2.2 Ajustar mensagens
- [ ] 2.3 Atualizar a documentação
`;

const tituloDoPrompt = () => /\*\*([^*]+)\*\*\)?\.?\s*$/m.exec(prompt.split('\n').slice(0, 3).join('\n'))?.[1] ?? 'Etapa';

if (formato === 'claude') emitir({ type: 'system', subtype: 'init', session_id: `falso-${process.pid}` });
if (formato === 'codex') emitir({ type: 'thread.started', thread_id: `falso-${process.pid}` });
if (formato === 'copilot') {
  copilotEvento('session.start', { sessionId: `falso-${process.pid}`, version: 1, producer: 'copilot-agent', copilotVersion: 'falso', context: { cwd: process.cwd() } });
  copilotEvento('assistant.turn_start', { turnId: '0' });
}
await espera(atraso);

if (process.env.AIKIT_FALSO_FALHAR === tarefa) {
  await texto('Algo deu errado de propósito (AIKIT_FALSO_FALHAR).');
  if (formato === 'claude') emitir({ type: 'result', is_error: true, result: `falha simulada em ${tarefa}`, total_cost_usd: 0.01, num_turns: turnos });
  else if (formato === 'codex') emitir({ type: 'turn.failed', error: { message: `falha simulada em ${tarefa}` } });
  else {
    copilotEvento('session.error', { errorType: 'query', message: `falha simulada em ${tarefa}` });
    emitir({ type: 'result', timestamp: new Date().toISOString(), sessionId: `falso-${process.pid}`, exitCode: 1, usage: { premiumRequests: 0 } });
  }
  process.exit(1);
}

switch (tarefa) {
  case 'planejar': {
    await ferramenta('Read', { file_path: 'README.md' });
    await ferramenta('Glob', { pattern: '**/*.ts' });
    await texto('Li a estrutura do projeto; montando as fases.');
    fim({
      titulo: /grande/i.test(prompt) ? 'App de finanças pessoais' : 'Loop de demonstração',
      regras: '- Siga o estilo do código existente.',
      foraDoEscopo: '- Deploy e infraestrutura.',
      escopo: [],
      prefixoCommit: 'feat(demo)',
      verificacoes: [{ rotulo: 'Sanidade', comando: 'node -e "process.exit(0)"', pasta: '.' }],
      fases: /grande/i.test(prompt)
        ? [
            { nome: 'Fundamentos', etapas: [
              { titulo: 'Estrutura do monorepo', assunto: 'estrutura-monorepo', descricao: 'Workspaces, tsconfig base e scripts.' },
              { titulo: 'Lint e testes', assunto: 'lint-e-testes', descricao: 'ESLint, Prettier e Vitest configurados.' },
              { titulo: 'Config. de ambiente', assunto: 'config-ambiente', descricao: 'Variáveis de ambiente validadas.' },
            ] },
            { nome: 'Dados', etapas: [
              { titulo: 'Esquema do banco', assunto: 'esquema-banco', descricao: 'Tabelas de contas e lançamentos.' },
              { titulo: 'Repo. de contas', assunto: 'repo-contas', descricao: 'Repositório de contas com testes.' },
              { titulo: 'Repo. de lançamentos', assunto: 'repo-lancamentos', descricao: 'Repositório de lançamentos com filtro por período.' },
              { titulo: 'Seeds de exemplo', assunto: 'seeds-exemplo', descricao: 'Dados de exemplo para desenvolvimento.' },
            ] },
            { nome: 'Telas', etapas: [
              { titulo: 'Tela de login', assunto: 'tela-login', descricao: 'Login com e-mail e senha.' },
              { titulo: 'Lista de lançamentos', assunto: 'lista-lancamentos', descricao: 'Lista com filtros.' },
              { titulo: 'Resumo mensal', assunto: 'resumo-mensal', descricao: 'Totais por categoria.' },
            ] },
            { nome: 'Entrega', etapas: [
              { titulo: 'Build de produção', assunto: 'build-producao', descricao: 'Build e variáveis de produção.' },
              { titulo: 'Documentação', assunto: 'documentacao', descricao: 'README e guia de uso.' },
            ] },
          ]
        : [
            {
              nome: 'Fundamentos',
              etapas: [
                { titulo: 'Estrutura inicial', assunto: 'estrutura-inicial', descricao: 'Cria a estrutura base.' },
                { titulo: 'Modelo de dados', assunto: 'modelo-de-dados', descricao: 'Define as entidades.' },
              ],
            },
            {
              nome: 'Telas',
              etapas: [{ titulo: 'Tela inicial', assunto: 'tela-inicial', descricao: 'Primeira tela.' }],
            },
          ],
    });
    break;
  }
  case 'propor':
  case 'antecipar': {
    const titulo = tituloDoPrompt();
    await ferramenta('Read', { file_path: 'README.md' });
    await texto(`Escrevendo a proposta de "${titulo}".`);
    fs.mkdirSync(spec, { recursive: true });
    const proposta = path.join(spec, 'proposta.md');
    if (!fs.existsSync(proposta))
      fs.writeFileSync(
        proposta,
        `# ${titulo}\n\nProposta gerada pelo agente falso.\n\n## Critérios de aceite\n\n- **CA-1** Dado o projeto, quando a etapa termina, então o arquivo da etapa existe.\n\n## Decisões tomadas sem consulta\n`,
      );
    await ferramenta('Write', { file_path: proposta });
    const tarefas = path.join(spec, 'tarefas.md');
    if (!fs.existsSync(tarefas)) fs.writeFileSync(tarefas, tarefasPadrao(titulo));
    await ferramenta('Write', { file_path: tarefas });
    fim({ titulo: titulo.toLowerCase(), comparacao: 'Ponto de partida conferido (Claude falso).' });
    break;
  }
  case 'tarefas': {
    await ferramenta('Read', { file_path: path.join(spec, 'proposta.md') });
    fs.writeFileSync(path.join(spec, 'tarefas.md'), `## Critérios de aceite\n\n- **CA-1** Dado a spec pronta, quando a etapa termina, então o arquivo da etapa existe.\n\n${tarefasPadrao('spec pronta')}`);
    await ferramenta('Write', { file_path: path.join(spec, 'tarefas.md') });
    fim({ titulo: 'implementa a spec pronta', comparacao: 'Spec pronta lida.' });
    break;
  }
  case 'aplicar': {
    const arquivo = path.join(spec, 'tarefas.md');
    const linhas = fs.readFileSync(arquivo, 'utf8').split('\n');
    let marcadas = 0;
    // AIKIT_FALSO_PASTAS=api,web: a entrega mexe nessas subpastas (uma pasta com vários repositórios)
    const demos = (process.env.AIKIT_FALSO_PASTAS ?? '.').split(',').map((p) => path.join(process.cwd(), p, 'aikit-demo'));
    const saida = path.join(demos[0], `${path.basename(spec)}.md`);
    for (const demo of demos) {
      fs.mkdirSync(demo, { recursive: true });
      if (demo !== demos[0]) fs.appendFileSync(path.join(demo, `${path.basename(spec)}.md`), `- etapa ${path.basename(spec)}\n`);
      // um teste por etapa (AIKIT_FALSO_SEM_TESTE=1 simula uma entrega sem teste)
      if (!process.env.AIKIT_FALSO_SEM_TESTE) {
        const teste = path.join(demo, `${path.basename(spec)}.test.ts`);
        if (!fs.existsSync(teste)) fs.writeFileSync(teste, `// teste falso da etapa ${path.basename(spec)}\n`);
      }
    }
    if (process.env.AIKIT_FALSO_DESATIVAR_TESTE) {
      const teste = path.join(process.cwd(), 'aikit-demo', 'existente.test.ts');
      fs.mkdirSync(path.dirname(teste), { recursive: true });
      fs.appendFileSync(teste, "it.skip('desativado para passar', () => {});\n");
    }
    for (let i = 0; i < linhas.length && marcadas < 3; i++) {
      const m = /^(\s*[-*] )\[ \] (.+)$/.exec(linhas[i]);
      if (!m) continue;
      await texto(`Implementando: ${m[2]}`);
      fs.appendFileSync(saida, `- ${m[2]}\n`);
      await ferramenta('Edit', { file_path: saida });
      await ferramenta('Bash', { command: 'node -e "process.exit(0)"' });
      linhas[i] = `${m[1]}[x] ${m[2]}`;
      // a primeira tarefa deixa um aprendizado para as próximas sessões
      const aprendizados = /`([^`]*aprendizados\.md)`/.exec(prompt)?.[1];
      if (aprendizados && marcadas === 0) {
        const alvo = path.join(process.cwd(), aprendizados);
        fs.mkdirSync(path.dirname(alvo), { recursive: true });
        fs.appendFileSync(alvo, `- [${path.basename(spec)} · aplicar] o comando de teste roda na raiz (aprendizado falso)\n`);
      }
      fs.writeFileSync(arquivo, linhas.join('\n'));
      marcadas++;
    }
    fim(undefined, `${marcadas} tarefa(s) concluída(s)`);
    break;
  }
  case 'skills':
  case 'consolidar': {
    const pasta = /`([^`]*skills)\/<nome>\/SKILL\.md`/.exec(prompt)?.[1] ?? '.claude/skills';
    const nome = tarefa === 'skills' ? 'convencoes-do-projeto' : 'aprendizados-dos-loops';
    const arquivo = path.join(process.cwd(), pasta, nome, 'SKILL.md');
    await ferramenta('Read', { file_path: 'README.md' });
    fs.mkdirSync(path.dirname(arquivo), { recursive: true });
    const existia = fs.existsSync(arquivo);
    fs.writeFileSync(arquivo, `---\nname: ${nome}\ndescription: Convenções do projeto (agente falso). Use antes de mexer no código.\n---\n\n# ${nome}\n\n- siga o estilo existente\n`);
    await ferramenta('Write', { file_path: arquivo });
    const criadas = existia ? [] : [path.join(pasta, nome, 'SKILL.md')];
    // o prompt pede o AGENTS.md quando o projeto não tem instruções para agentes
    if (/Crie também o `AGENTS\.md`/.test(prompt)) {
      fs.writeFileSync(path.join(process.cwd(), 'AGENTS.md'), '# Projeto\n\nInstruções para agentes (agente falso).\n');
      await ferramenta('Write', { file_path: 'AGENTS.md' });
      criadas.push('AGENTS.md');
    }
    fim({ criadas, atualizadas: existia ? [path.join(pasta, nome, 'SKILL.md')] : [], resumo: `skill ${nome} escrita` });
    break;
  }
  case 'revisar': {
    await ferramenta('Bash', { command: 'git diff --stat' });
    const tarefas = fs.readFileSync(path.join(spec, 'tarefas.md'), 'utf8');
    const primeira = !/## Revisão/.test(tarefas);
    // a evidência do CA-1: o teste que o Aplicar falso escreve na primeira pasta da entrega
    const pastaDemo = (process.env.AIKIT_FALSO_PASTAS ?? '.').split(',')[0];
    const evidencias = [{ criterio: 'CA-1', arquivo: path.join(pastaDemo, 'aikit-demo', `${path.basename(spec)}.test.ts`).replace(/^\.\//, ''), teste: `teste falso da etapa ${path.basename(spec)}` }];
    // AIKIT_FALSO_REVISAO=ajustes: a primeira revisão pede um ajuste; a seguinte aprova
    if (process.env.AIKIT_FALSO_REVISAO === 'ajustes' && primeira) {
      await texto('Falta cobrir um caso do critério CA-1.');
      fim({ aprovado: false, resumo: 'falta um caso', problemas: ['o CA-1 não cobre o caso vazio'], tarefasNovas: ['Cobrir o caso vazio do CA-1 com teste'], evidencias });
    } else if (process.env.AIKIT_FALSO_REVISAO === 'sem-evidencia' && primeira) {
      // aprova, mas sem apontar o teste: o aikit não aceita e cria a tarefa
      await texto('A entrega parece cumprir os critérios.');
      fim({ aprovado: true, resumo: 'parece cumprir', problemas: [], tarefasNovas: [], evidencias: [] });
    } else {
      await texto('A entrega cumpre os critérios de aceite.');
      fim({ aprovado: true, resumo: 'cumpre os critérios', problemas: [], tarefasNovas: [], evidencias });
    }
    break;
  }
  case 'recuperar': {
    await ferramenta('Bash', { command: 'git status --short' });
    // a demonstração de recuperação usa a verificação `test -f aikit-demo/recuperado.txt`
    fs.mkdirSync(path.join(process.cwd(), 'aikit-demo'), { recursive: true });
    fs.writeFileSync(path.join(process.cwd(), 'aikit-demo', 'recuperado.txt'), 'ok\n');
    await ferramenta('Write', { file_path: 'aikit-demo/recuperado.txt' });
    await texto('Encontrei a causa e corrigi.');
    fim({ resolvido: true, causa: 'faltava o arquivo aikit-demo/recuperado.txt', oQueFez: 'criou aikit-demo/recuperado.txt', precisaPessoa: false, oQueFazer: '' });
    break;
  }
  default: {
    await ferramenta('Bash', { command: 'git diff --stat' });
    await texto('Corrigido.');
    fim(undefined);
  }
}
