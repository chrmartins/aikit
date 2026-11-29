import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
  agenteFalso,
  anteriorComparavel,
  avaliar,
  comparar,
  executarCenario,
  impressaoDosPrompts,
  listarCenarios,
  listarRelatorios,
} from '../src/avaliacao/avaliacao.js';
import { repositorio } from './apoio.js';

test('cenários do aikit e do projeto', () => {
  const { projeto } = repositorio();
  const pasta = path.join(projeto.aikit, 'cenarios', 'meu-cenario');
  fs.mkdirSync(path.join(pasta, 'specs'), { recursive: true });
  fs.writeFileSync(path.join(pasta, 'cenario.json'), JSON.stringify({ titulo: 'Meu cenário', descricao: 'x', aceite: [{ rotulo: 'nunca', comando: 'exit 1' }] }));
  fs.writeFileSync(path.join(pasta, 'specs', '01-a.md'), '# A\n\n- [ ] fazer a\n');
  const cenarios = listarCenarios(projeto);
  assert.deepEqual(
    cenarios.map((c) => [c.id, c.fonte]),
    [
      ['corrigir-bug', 'aikit'],
      ['fumaca', 'aikit'],
      ['funcao-com-testes', 'aikit'],
      ['meu-cenario', 'projeto'],
    ],
  );
  assert.ok(cenarios.find((c) => c.id === 'funcao-com-testes')!.aceite.length > 0);
  assert.equal(agenteFalso('claude'), true, 'nos testes, os agentes apontam para o falso');
  assert.match(impressaoDosPrompts(), /^[0-9a-f]{12}$/);
});

test('fumaça passa; um bug que o agente falso não corrige falha no loop e no aceite escondido', async () => {
  repositorio();
  const cenarios = listarCenarios();
  const fumaca = await executarCenario(cenarios.find((c) => c.id === 'fumaca')!, { agente: 'claude', repeticao: 1 });
  assert.equal(fumaca.sucesso, true, JSON.stringify(fumaca));
  assert.equal(fumaca.status, 'concluido');
  assert.equal(fumaca.entregues, 1);
  assert.ok(fumaca.sessoes > 0 && fumaca.custo > 0);
  assert.equal(fumaca.pasta, undefined, 'a pasta temporária foi apagada');

  const bug = await executarCenario(cenarios.find((c) => c.id === 'corrigir-bug')!, { agente: 'claude', repeticao: 1, manter: true });
  assert.equal(bug.sucesso, false);
  assert.notEqual(bug.status, 'concluido', 'a verificação de partida falha: o agente falso não corrige o bug');
  assert.equal(bug.aceite[0].ok, false, 'o aceite escondido também pega');
  assert.ok(bug.correcoes > 0, 'o loop tentou corrigir');
  assert.ok(bug.pasta && fs.existsSync(path.join(bug.pasta, '.aikit-aceite', 'periodo.aceite.test.ts')), 'o aceite só entra no fim');
  fs.rmSync(bug.pasta!, { recursive: true, force: true });
});

test('avaliar grava o relatório, resume por cenário e compara com o anterior', async () => {
  const { projeto } = repositorio();
  const primeiro = await avaliar(projeto, { agente: 'claude', cenarios: ['fumaca'], repeticoes: 2 });
  assert.equal(primeiro.resultados.length, 2);
  assert.deepEqual(
    primeiro.resumo.map((r) => [r.cenario, r.sucessos, r.execucoes, r.taxaDeSucesso]),
    [['fumaca', 2, 2, 1]],
  );
  assert.ok(fs.existsSync(path.join(projeto.aikit, 'avaliacoes', `${primeiro.id}.json`)));
  const md = fs.readFileSync(path.join(projeto.aikit, 'avaliacoes', `${primeiro.id}.md`), 'utf8');
  assert.match(md, /\| Fumaça \| 2\/2 \(100%\) \|/);
  assert.match(md, new RegExp(`prompts \`${primeiro.prompts}\``));

  await new Promise((r) => setTimeout(r, 1100));
  const segundo = await avaliar(projeto, { agente: 'claude', cenarios: ['fumaca'] });
  assert.equal(listarRelatorios(projeto)[0].id, segundo.id);
  assert.equal(anteriorComparavel(projeto, segundo)?.id, primeiro.id);
  assert.deepEqual(comparar(primeiro, segundo)[0].taxaDeSucesso, [1, 1]);
  assert.match(fs.readFileSync(path.join(projeto.aikit, 'avaliacoes', `${segundo.id}.md`), 'utf8'), /## Comparado com .*os mesmos/);
  await assert.rejects(avaliar(projeto, { agente: 'claude', cenarios: ['nao-existe'] }), /cenário desconhecido: nao-existe/);
});
