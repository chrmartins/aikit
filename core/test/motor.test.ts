import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AGENTES, novaLeitura } from '../src/agentes/agentes.js';
import { respostaEstruturada } from '../src/agentes/sessao.js';
import { aprovar } from '../src/loops/controle.js';
import { assinatura } from '../src/loops/iteracao.js';
import { caminhos, criarDeSpecs, entregues, etapas, gravarLoop, lerEventos, lerLoop, statusEfetivo } from '../src/loops/loops.js';
import { planejarLoop } from '../src/loops/planejador.js';
import { tituloDeEntrega } from '../src/loops/passos.js';
import { progresso } from '../src/loops/tarefas.js';
import { executarVigia } from '../src/loops/vigia.js';
import { repositorio, semAprovacaoDeFase } from './apoio.js';

test('loop de um objetivo: planeja, entrega todas as etapas e commita cada uma', async () => {
  const { projeto, log } = repositorio();
  const criado = await planejarLoop(projeto, 'demo', 'Um app de demonstração');
  assert.equal(criado.status, 'rascunho');
  assert.equal(etapas(criado).length, 3);
  aprovar(projeto, 'demo');
  semAprovacaoDeFase(projeto, 'demo');
  assert.equal(await executarVigia(projeto, 'demo'), 'concluido');

  const loop = lerLoop(projeto, 'demo')!;
  assert.equal(loop.status, 'concluido');
  assert.equal(entregues(loop), 3);
  assert.equal(loop.iteracao, null);
  for (const e of etapas(loop)) {
    assert.match(e.commit ?? '', /^[0-9a-f]{7}$/);
    assert.equal(e.passos?.length, 8);
    assert.ok(e.sessoes?.length, 'guarda as sessões da iteração');
    const arquivada = path.join(caminhos(projeto, 'demo').arquivo, e.spec);
    assert.ok(fs.existsSync(path.join(arquivada, 'proposta.md')));
    assert.equal(progresso(arquivada).feitas, progresso(arquivada).total);
  }
  const commits = log('log', '--format=%s').trim().split('\n');
  assert.equal(commits.filter((c) => c.startsWith('docs(demo): proposta')).length, 3);
  assert.equal(commits.filter((c) => c.startsWith('feat(demo):')).length, 3);
  assert.ok(loop.totais.custo > 0 && loop.totais.sessoes > 3 && loop.totais.commits === 6);
  // a proposta da etapa 2 foi escrita em paralelo ao apply da etapa 1
  assert.ok(lerEventos(caminhos(projeto, 'demo')).some((e) => /proposta antecipada da etapa 2 pronta/.test(e.texto)));
  assert.ok(!fs.existsSync(caminhos(projeto, 'demo').pid), 'o vigia apaga o pid ao terminar');
});

test('verificação que falha abre recuperação; a pós-condição decide e o passo fica "aviso"', async () => {
  const { projeto } = repositorio();
  await planejarLoop(projeto, 'rec', 'objetivo');
  semAprovacaoDeFase(projeto, 'rec');
  const loop = lerLoop(projeto, 'rec')!;
  loop.status = 'pendente';
  loop.fases = [loop.fases[0]];
  loop.fases[0].etapas = [loop.fases[0].etapas[0]];
  loop.config.verificacoes = [{ id: 't', rotulo: 'Testes', comando: 'test -f aikit-demo/recuperado.txt', pasta: '.' }];
  loop.config.limites = { correcoes: 1 };
  gravarLoop(projeto, loop);
  assert.equal(await executarVigia(projeto, 'rec'), 'concluido');
  const final = lerLoop(projeto, 'rec')!;
  const partida = etapas(final)[0].passos!.find((p) => p.id === 'partida')!;
  assert.equal(partida.situacao, 'aviso');
  assert.equal(partida.recuperacoes?.[0].resolvida, true);
  assert.equal(final.totais.recuperacoes, 1);
  assert.equal(final.totais.recuperacoesResolvidas, 1);
  assert.equal(final.totais.correcoes, 1);
});

test('sessão que sempre falha esgota as tentativas e o loop termina "falhou"', async () => {
  const { projeto } = repositorio();
  await planejarLoop(projeto, 'falha', 'objetivo');
  aprovar(projeto, 'falha');
  semAprovacaoDeFase(projeto, 'falha');
  process.env.AIKIT_FALSO_FALHAR = 'aplicar';
  try {
    assert.equal(await executarVigia(projeto, 'falha'), 'falhou');
  } finally {
    delete process.env.AIKIT_FALSO_FALHAR;
  }
  const loop = lerLoop(projeto, 'falha')!;
  assert.equal(loop.status, 'falhou');
  assert.ok(loop.iteracao);
  const aplicar = loop.iteracao.passos.find((p) => p.id === 'aplicar')!;
  assert.equal(aplicar.situacao, 'falhou');
  assert.ok(loop.ultimaExecucao?.motivo);
  // retomada: continua do passo em que parou e termina
  assert.equal(await executarVigia(projeto, 'falha'), 'concluido');
  assert.equal(entregues(lerLoop(projeto, 'falha')!), 3);
});

test('pausa pedida: termina o passo atual e para; continuar retoma', async () => {
  const { projeto } = repositorio();
  await planejarLoop(projeto, 'pausa', 'objetivo');
  aprovar(projeto, 'pausa');
  semAprovacaoDeFase(projeto, 'pausa');
  const c = caminhos(projeto, 'pausa');
  const vigia = executarVigia(projeto, 'pausa');
  setTimeout(() => fs.writeFileSync(c.controle, JSON.stringify({ pausar: true, parar: false })), 30);
  assert.equal(await vigia, 'pausado');
  const pausado = lerLoop(projeto, 'pausa')!;
  assert.ok(entregues(pausado) < 3);
  assert.equal(await executarVigia(projeto, 'pausa'), 'concluido');
});

test('loop de specs prontas: fases pelas subpastas, tarefas do checklist, sem git', async () => {
  const { projeto, raiz } = repositorio(false);
  const specs = path.join(raiz, 'minhas-specs');
  fs.mkdirSync(path.join(specs, '1-base'), { recursive: true });
  fs.mkdirSync(path.join(specs, '2-telas'), { recursive: true });
  fs.writeFileSync(path.join(specs, '1-base', '01-modelo.md'), '# Modelo de dados\n\n- [ ] criar tipos\n- [ ] testar tipos\n');
  fs.writeFileSync(path.join(specs, '2-telas', '01-login.md'), '# Tela de login\n\nSem checklist: o Claude escreve as tarefas.\n');
  const loop = criarDeSpecs(projeto, 'prontas', specs);
  semAprovacaoDeFase(projeto, 'prontas');
  assert.equal(loop.status, 'pendente');
  assert.deepEqual(loop.fases.map((f) => f.nome), ['Base', 'Telas']);
  assert.equal(etapas(loop)[0].titulo, 'Modelo de dados');
  assert.equal(await executarVigia(projeto, 'prontas'), 'concluido');
  const final = lerLoop(projeto, 'prontas')!;
  assert.equal(entregues(final), 2);
  const [modelo, login] = etapas(final);
  assert.equal(modelo.passos?.find((p) => p.id === 'propor')?.custo, 0, 'spec pronta com tarefas não chama o Claude');
  assert.ok((login.passos?.find((p) => p.id === 'propor')?.custo ?? 0) > 0, 'sem tarefas, o Claude escreve o tarefas.md');
  assert.equal(modelo.passos?.find((p) => p.id === 'commitEntrega')?.situacao, 'ok');
  assert.equal(statusEfetivo(projeto, final), 'concluido');
});

test('status executando sem vigia vivo aparece como interrompido', async () => {
  const { projeto } = repositorio();
  await planejarLoop(projeto, 'morto', 'objetivo');
  const loop = lerLoop(projeto, 'morto')!;
  loop.status = 'executando';
  gravarLoop(projeto, loop);
  fs.mkdirSync(caminhos(projeto, 'morto').execucao, { recursive: true });
  fs.writeFileSync(caminhos(projeto, 'morto').pid, '999999');
  assert.equal(statusEfetivo(projeto, loop), 'interrompido');
});

test('stream-json: atividades, resultado e resposta estruturada', () => {
  const leitura = novaLeitura();
  const r = AGENTES.claude.lerLinha(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: '/raiz/src/a.ts' } }] } }), leitura, '/raiz');
  assert.deepEqual(r.map((a) => [a.ferramenta, a.texto]), [['Edit', 'src/a.ts']]);
  AGENTES.claude.lerLinha(JSON.stringify({ type: 'result', is_error: false, result: 'ok\n```json\n{"titulo":"x","comparacao":"y"}\n```' }), leitura, '/raiz');
  assert.deepEqual(respostaEstruturada(leitura.resultado), { titulo: 'x', comparacao: 'y' });
  assert.equal(assinatura('verificar', 'Erro em /a/b/c.ts:12 commit abc1234'), assinatura('verificar', 'Erro em /x/y/c.ts:99 commit def5678'));
});

test('título do commit de entrega: descreve a mudança, não a proposta', () => {
  assert.equal(tituloDeEntrega('adiciona o formulário de contato', 'Formulário'), 'adiciona o formulário de contato');
  assert.equal(tituloDeEntrega('Propõe a spec da etapa 3 · Formulário de contato e rodapé', 'Formulário de contato e rodapé'), 'formulário de contato e rodapé');
  assert.equal(tituloDeEntrega('feat(site): Cria o rodapé.', 'Rodapé'), 'cria o rodapé');
  assert.equal(tituloDeEntrega(undefined, 'Menu mobile'), 'menu mobile');
});

test('os commits do loop levam o .aikit/.gitignore', async () => {
  const { projeto, log } = repositorio();
  await planejarLoop(projeto, 'ignore', 'Um app de demonstração');
  aprovar(projeto, 'ignore');
  semAprovacaoDeFase(projeto, 'ignore');
  assert.equal(await executarVigia(projeto, 'ignore'), 'concluido');
  assert.match(log('ls-files', '.aikit/.gitignore'), /\.aikit\/\.gitignore/);
});
