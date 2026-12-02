import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AGENTES, concluirLeitura, novaLeitura } from '../src/agentes/agentes.js';
import { agentePadrao, COTACAO_PADRAO, definirCotacao, definirPrecoDoToken, detectarAgentes, lerPreferencias, modeloPreferido, PRECOS_PADRAO, precoDoToken, preferir } from '../src/agentes/preferencias.js';
import { gasto } from '../src/util/formato.js';
import { ehCotaEsgotada, respostaEstruturada } from '../src/agentes/sessao.js';
import { aprovar, conferir, trocarAgente } from '../src/loops/controle.js';
import { criarDeSpecs, etapas, lerLoop } from '../src/loops/loops.js';
import { planejarLoop } from '../src/loops/planejador.js';
import { executarVigia } from '../src/loops/vigia.js';
import { repositorio, semAprovacaoDeFase } from './apoio.js';

for (const agente of ['codex', 'copilot'] as const)
  test(`loop inteiro com o ${AGENTES[agente].nome}: planeja, entrega e guarda o agente`, async () => {
    const { projeto, log } = repositorio();
    await planejarLoop(projeto, `com-${agente}`, 'Um app pequeno', { agente, modelo: 'modelo-x' });
    const rascunho = lerLoop(projeto, `com-${agente}`)!;
    assert.equal(rascunho.config.agente, agente);
    assert.equal(rascunho.config.modelo, 'modelo-x');
    assert.ok(etapas(rascunho).length > 0, 'a resposta estruturada (bloco json) virou o plano');
    aprovar(projeto, `com-${agente}`);
    semAprovacaoDeFase(projeto, `com-${agente}`);
    assert.equal(await executarVigia(projeto, `com-${agente}`), 'concluido');
    const loop = lerLoop(projeto, `com-${agente}`)!;
    assert.equal(loop.totais.entregues, etapas(loop).length);
    const sessoes = etapas(loop).flatMap((e) => e.sessoes ?? []);
    assert.ok(sessoes.length && sessoes.every((s) => s.agente === agente && s.modelo === 'modelo-x'));
    assert.ok(sessoes.some((s) => (s.tokens ?? 0) > 0), 'Codex e Copilot informam tokens');
    if (agente === 'copilot') assert.ok(sessoes.some((s) => s.premium === 1), 'o Copilot informa as requisições premium');
    assert.match(log('log', '--oneline'), /feat\(demo\)/);
  });

test('preferências da máquina: agente e modelo de cada agente', () => {
  repositorio();
  assert.equal(lerPreferencias().agente, undefined);
  // sem escolha, vale o primeiro instalado (aqui os três, pelas variáveis do agente falso)
  assert.equal(agentePadrao(), 'claude');
  preferir('copilot', 'auto');
  preferir('codex');
  assert.equal(agentePadrao(), 'codex');
  assert.equal(modeloPreferido('copilot'), 'auto');
  assert.equal(modeloPreferido('codex'), '');
  assert.ok(detectarAgentes().every((a) => a.instalado && a.onde?.startsWith('AIKIT_')));
});

test('gasto em reais: preço do token e cotação já preenchidos, alteráveis e desligáveis', async () => {
  repositorio();
  const espera = () => new Promise((r) => setTimeout(r, 2100)); // as preferências são relidas a cada 2 s
  assert.equal(precoDoToken('copilot'), PRECOS_PADRAO.copilot, 'já vem preenchido');
  assert.equal(lerPreferencias().cotacao, COTACAO_PADRAO);
  await espera();
  // 2.000.000 tokens × $ 3 por milhão = $ 6,00 × 5,59 = R$ 33,54
  assert.equal(gasto(0, 2_000_000, 'copilot'), '2.000.000 tokens · ≈ R$ 33,54');
  assert.equal(gasto(2, 0, 'claude'), '$ 2,00 · ≈ R$ 11,18', 'quem informa custo: dólares e reais');
  definirPrecoDoToken('copilot', 2);
  definirCotacao(5);
  preferir('copilot', 'auto');
  assert.equal(precoDoToken('copilot'), 2, 'trocar a preferência não apaga o preço');
  await espera();
  assert.equal(gasto(0, 2_000_000, 'copilot'), '2.000.000 tokens · ≈ R$ 20,00');
  definirCotacao(0);
  await espera();
  assert.equal(gasto(0, 2_000_000, 'copilot'), '2.000.000 tokens · ≈ $ 4,00', 'sem cotação: estimativa em dólares');
  definirPrecoDoToken('copilot', 0);
  await espera();
  assert.equal(precoDoToken('copilot'), undefined, '0 desliga (e não volta o padrão)');
  assert.equal(gasto(0, 12_345, 'copilot'), '12.345 tokens');
  assert.throws(() => definirPrecoDoToken('codex', -1), /maior ou igual a zero/);
  assert.throws(() => definirCotacao(-1), /maior ou igual a zero/);
});

test('um loop novo nasce com o agente preferido; trocar o agente vale para o loop parado', async () => {
  const { projeto, raiz } = repositorio();
  preferir('copilot', 'claude-haiku-5.5');
  const specs = fs.mkdtempSync(path.join(raiz, 'specs-'));
  fs.writeFileSync(path.join(specs, '01-a.md'), '# A\n\n- [ ] fazer a\n');
  criarDeSpecs(projeto, 'preferido', specs);
  assert.equal(lerLoop(projeto, 'preferido')!.config.agente, 'copilot');
  assert.equal(lerLoop(projeto, 'preferido')!.config.modelo, 'claude-haiku-5.5');
  trocarAgente(projeto, 'preferido', 'codex', '');
  const loop = lerLoop(projeto, 'preferido')!;
  assert.equal(loop.config.agente, 'codex');
  assert.equal(loop.config.modelo, undefined);
  delete process.env.AIKIT_CODEX;
  try {
    assert.ok(conferir(projeto, loop).some((p) => /OpenAI Codex/.test(p) && /não está instalado/.test(p)) || !!detectarAgentes().find((a) => a.id === 'codex')?.instalado);
  } finally {
    repositorio();
  }
});

test('leitura dos formatos do Codex e do Copilot', () => {
  const codex = novaLeitura();
  const a1 = AGENTES.codex.lerLinha(JSON.stringify({ type: 'item.started', item: { type: 'command_execution', command: 'npm test' } }), codex, '/r');
  const a2 = AGENTES.codex.lerLinha(JSON.stringify({ type: 'item.completed', item: { type: 'file_change', changes: [{ path: '/r/src/a.ts' }] } }), codex, '/r');
  AGENTES.codex.lerLinha(JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 'feito\n```json\n{"titulo":"t","comparacao":"c"}\n```' } }), codex, '/r');
  AGENTES.codex.lerLinha(JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 100, output_tokens: 20 } }), codex, '/r');
  assert.deepEqual([...a1, ...a2].map((a) => [a.ferramenta, a.texto]), [['Bash', 'npm test'], ['Edit', 'src/a.ts']]);
  const r = concluirLeitura(codex, 0);
  assert.equal(r.erro, false);
  assert.equal(r.tokens, 120);
  assert.deepEqual(respostaEstruturada(r), { titulo: 't', comparacao: 'c' });
  const falhou = novaLeitura();
  AGENTES.codex.lerLinha(JSON.stringify({ type: 'turn.failed', error: { message: 'You are not logged in' } }), falhou, '/r');
  assert.match(concluirLeitura(falhou, 1).texto ?? '', /not logged in/);

  // a sequência que o Copilot CLI 1.0.117 escreveu de verdade (resumida), com a cota do mês esgotada
  const real = [
    { type: 'session.start', data: { sessionId: 's1', producer: 'copilot-agent', copilotVersion: '1.0.117' }, id: 'a', timestamp: 't', parentId: null },
    { type: 'session.model_change', data: { source: 'startup', newModel: 'claude-sonnet-5.5' }, id: 'b', timestamp: 't', parentId: 'a' },
    { type: 'user.message', data: { content: 'responda apenas: ok' }, id: 'c', timestamp: 't', parentId: 'b' },
    { type: 'assistant.turn_start', data: { turnId: '0' }, id: 'd', timestamp: 't', parentId: 'c' },
    { type: 'model.call_failure', data: { statusCode: 402, errorCode: 'quota_exceeded' }, ephemeral: true, id: 'e', timestamp: 't', parentId: 'd' },
    { type: 'assistant.turn_end', data: { turnId: '0' }, id: 'f', timestamp: 't', parentId: 'd' },
    { type: 'session.error', data: { errorType: 'quota', message: 'You have exceeded your monthly quota (Request ID: X)', statusCode: 402, errorCode: 'quota_exceeded' }, id: 'g', timestamp: 't', parentId: 'f' },
    { type: 'result', timestamp: 't', sessionId: 's1', exitCode: 1, usage: { premiumRequests: 0, totalApiDurationMs: 0, sessionDurationMs: 2992 } },
  ];
  const cota = novaLeitura();
  for (const e of real) AGENTES.copilot.lerLinha(JSON.stringify(e), cota, '/r');
  const r2 = concluirLeitura(cota, 1);
  assert.equal(r2.erro, true);
  assert.equal(r2.status, 402);
  assert.equal(r2.premium, 0);
  assert.ok(ehCotaEsgotada(r2.texto ?? ''), 'cota esgotada: não adianta esperar e tentar de novo');

  // uma sessão que deu certo, no mesmo formato (tipos do @github/copilot-sdk)
  const ok = novaLeitura();
  const ativ = [
    { type: 'assistant.turn_start', data: { turnId: '0' } },
    { type: 'tool.execution_start', data: { toolCallId: 't1', toolName: 'bash', arguments: { command: 'npm test' } } },
    { type: 'tool.execution_start', data: { toolCallId: 't2', toolName: 'report_intent', arguments: { intent: 'x' } } },
    { type: 'tool.execution_complete', data: { toolCallId: 't1', success: true } },
    { type: 'assistant.message', data: { messageId: 'm1', content: 'pronto\n```json\n{"titulo":"t","comparacao":"c"}\n```' } },
    { type: 'assistant.usage', data: { model: 'm', inputTokens: 900, outputTokens: 100 }, ephemeral: true },
    { type: 'result', exitCode: 0, usage: { premiumRequests: 1 } },
  ].flatMap((e) => AGENTES.copilot.lerLinha(JSON.stringify(e), ok, '/r'));
  assert.deepEqual(ativ.map((a) => [a.ferramenta ?? 'texto', a.texto.slice(0, 8)]), [['bash', 'npm test'], ['texto', 'pronto `']]);
  const r3 = concluirLeitura(ok, 0);
  assert.equal(r3.erro, false);
  assert.equal(r3.tokens, 1000);
  assert.equal(r3.premium, 1);
  assert.deepEqual(respostaEstruturada(r3), { titulo: 't', comparacao: 'c' });
});

test('linha de comando de cada agente: bloqueios, modelo e instruções do loop', () => {
  const pedido = { prompt: 'faça X', sistema: 'regras do loop', tarefa: 'aplicar', modelo: 'm1', raiz: '/r', esquema: { type: 'object' } };
  const claude = AGENTES.claude.argumentos(pedido);
  assert.ok(claude.includes('--append-system-prompt') && claude.includes('Bash(git commit:*)') && claude.includes('--json-schema'));
  const codex = AGENTES.codex.argumentos(pedido);
  assert.deepEqual(codex.slice(0, 2), ['exec', '--json']);
  assert.ok(codex.includes('workspace-write') && codex[codex.indexOf('--model') + 1] === 'm1');
  assert.match(codex[codex.length - 1], /<instrucoes-do-aikit>[\s\S]*regras do loop[\s\S]*faça X[\s\S]*git commit[\s\S]*```json/);
  const copilot = AGENTES.copilot.argumentos(pedido);
  assert.ok(copilot.includes('--allow-all-tools') && copilot.some((a) => a.startsWith('--deny-tool=') && a.includes('shell(git push:*)')));
});
