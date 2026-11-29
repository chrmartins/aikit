import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { conferir, definirOrcamento } from '../src/loops/controle.js';
import { caminhos, criarDeSpecs, etapas, gravarLoop, lerEventos, lerLoop } from '../src/loops/loops.js';
import { juntarOrcamento, lerLimite, limitesDoOrcamento, limitesSemMedida, orcamentoEsgotado } from '../src/loops/orcamento.js';
import { executarVigia } from '../src/loops/vigia.js';
import { repositorio } from './apoio.js';

function loopDeSpecs(nome: string, etapasDoLoop: number, escolha: { agente?: 'claude' | 'codex' | 'copilot' } = {}) {
  const r = repositorio();
  const specs = fs.mkdtempSync(path.join(r.raiz, 'specs-'));
  for (let i = 1; i <= etapasDoLoop; i++) fs.writeFileSync(path.join(specs, `0${i}-etapa.md`), `# Etapa ${i}\n\n- [ ] fazer a etapa ${i}\n`);
  criarDeSpecs(r.projeto, nome, specs, {}, escolha);
  fs.rmSync(specs, { recursive: true, force: true });
  return r;
}

test('custo: ao passar do limite, nenhuma sessão nova começa e o loop pausa; com mais orçamento, continua', async () => {
  const { projeto } = loopDeSpecs('caro', 3);
  definirOrcamento(projeto, 'caro', { custo: 0.3 });
  assert.equal(await executarVigia(projeto, 'caro'), 'pausado');
  const pausado = lerLoop(projeto, 'caro')!;
  assert.match(pausado.ultimaExecucao?.motivo ?? '', /o orçamento do loop acabou: custo US\$ [\d,]+ de US\$ 0,30/);
  assert.match(pausado.ultimaExecucao?.oQueFazer ?? '', /loops:orcamento --loop=caro/);
  assert.ok(pausado.totais.entregues < 3, 'parou antes de entregar tudo');
  // a sessão em andamento termina: o gasto passa do limite em no máximo uma sessão (até US$ 0,45 no agente falso)
  assert.ok(pausado.totais.custo < 0.3 + 0.46, `custo ${pausado.totais.custo}`);
  if (pausado.iteracao) assert.ok(pausado.iteracao.passos.every((p) => p.situacao !== 'rodando' && p.situacao !== 'falhou'), 'o passo interrompido volta para pendente');
  assert.ok(conferir(projeto, pausado).some((p) => /aumente o orçamento/.test(p)), 'continuar exige aumentar o orçamento');

  definirOrcamento(projeto, 'caro', { custo: 100 });
  assert.equal(await executarVigia(projeto, 'caro'), 'concluido');
  assert.equal(lerLoop(projeto, 'caro')!.totais.entregues, 3);
});

test('tokens com o Codex e o aviso de 80%', async () => {
  const { projeto } = loopDeSpecs('tokens', 3, { agente: 'codex' });
  definirOrcamento(projeto, 'tokens', { tokens: 10_000 });
  // começa com 85% gasto: avisa antes da primeira sessão e pausa quando passa de 100%
  const inicio = lerLoop(projeto, 'tokens')!;
  inicio.totais.tokens = 8_500;
  gravarLoop(projeto, inicio);
  assert.equal(await executarVigia(projeto, 'tokens'), 'pausado');
  const loop = lerLoop(projeto, 'tokens')!;
  assert.ok((loop.totais.tokens ?? 0) >= 10_000, 'o Codex informa os tokens de cada sessão');
  assert.match(loop.ultimaExecucao?.motivo ?? '', /tokens [\d.]+ tokens de 10\.000 tokens/);
  assert.ok(lerEventos(caminhos(projeto, 'tokens')).some((e) => e.nivel === 'aviso' && /orçamento: tokens em \d+%/.test(e.texto)));
});

test('tempo: um loop que já usou as horas do orçamento nem começa a etapa', async () => {
  const { projeto } = loopDeSpecs('horas', 2);
  const loop = lerLoop(projeto, 'horas')!;
  loop.totais.duracaoMs = 2 * 3_600_000;
  loop.config.orcamento = { horas: 2 };
  gravarLoop(projeto, loop);
  assert.equal(await executarVigia(projeto, 'horas'), 'pausado');
  const depois = lerLoop(projeto, 'horas')!;
  assert.equal(depois.totais.sessoes, 0, 'nenhuma sessão rodou');
  assert.match(depois.ultimaExecucao?.motivo ?? '', /tempo 2h00m00s de 2h00m00s/);
  assert.equal(etapas(depois).filter((e) => e.status === 'entregue').length, 0);
});

test('orçamento: leitura, junção, limites e o que cada agente mede', () => {
  assert.equal(lerLimite('30,5'), 30.5);
  assert.equal(lerLimite('0'), undefined);
  assert.equal(lerLimite(''), undefined);
  assert.throws(() => lerLimite('caro'), /valor inválido/);
  assert.deepEqual(juntarOrcamento({ custo: 10, horas: 2 }, { custo: 20, horas: null, tokens: 5 }), { custo: 20, tokens: 5 });
  assert.equal(juntarOrcamento({ custo: 10 }, { custo: null }), undefined);
  assert.deepEqual(limitesSemMedida({ custo: 10, tokens: 1000 }, 'codex'), ['custo']);
  assert.deepEqual(limitesSemMedida({ custo: 10, premium: 50 }, 'claude'), ['premium']);
  assert.deepEqual(limitesSemMedida({ premium: 50, horas: 1 }, 'copilot'), []);

  const { projeto } = loopDeSpecs('contas', 1);
  const loop = lerLoop(projeto, 'contas')!;
  assert.equal(orcamentoEsgotado(loop), undefined, 'sem orçamento, nunca acaba');
  loop.config.orcamento = { custo: 10 };
  loop.totais.custo = 4;
  assert.deepEqual(
    limitesDoOrcamento(loop).map((l) => [l.nome, l.texto, l.fracao]),
    [['custo', 'US$ 4,00 de US$ 10,00', 0.4]],
  );
});
