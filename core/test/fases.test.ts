import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ajustarGarantias, aprovar, conferir } from '../src/loops/controle.js';
import { aprovarFase, pedirAjustes } from '../src/loops/fases.js';
import { caminhos, criarDeSpecs, etapas, lerLoop, pastaDaSpec } from '../src/loops/loops.js';
import { planejarLoop } from '../src/loops/planejador.js';
import { executarVigia } from '../src/loops/vigia.js';
import { repositorio } from './apoio.js';

test('aprovação por fase: para ao fim da fase, não antecipa a próxima e segue depois de aprovada', async () => {
  const { projeto } = repositorio();
  // o plano do agente falso: Fundamentos (etapas 1 e 2) e Telas (etapa 3)
  await planejarLoop(projeto, 'fases', 'Um app de demonstração');
  aprovar(projeto, 'fases');
  ajustarGarantias(projeto, 'fases', { aprovarFases: true });

  assert.equal(await executarVigia(projeto, 'fases'), 'aguardando');
  let loop = lerLoop(projeto, 'fases')!;
  assert.equal(loop.totais.entregues, 2, 'entregou só a fase Fundamentos');
  assert.equal(loop.aprovacaoDeFase?.fase, 'Fundamentos');
  assert.equal(loop.aprovacaoDeFase?.proxima, 'Telas');
  assert.equal(loop.aprovacaoDeFase?.commits.length, 2);
  assert.match(loop.ultimaExecucao?.motivo ?? '', /a fase "Fundamentos" foi entregue \(2 etapa\(s\)\) e espera a sua aprovação antes da fase "Telas"/);
  assert.match(loop.ultimaExecucao?.oQueFazer ?? '', /loops:aprovar-fase --loop=fases/);
  const etapa3 = etapas(loop).find((e) => e.numero === 3)!;
  assert.ok(!fs.existsSync(pastaDaSpec(caminhos(projeto, 'fases'), etapa3)), 'a proposta da próxima fase não foi antecipada');
  assert.ok(conferir(projeto, loop).some((p) => /espera aprovação/.test(p)), 'continuar exige a aprovação');
  // mesmo que alguém suba o vigia, ele não passa da fase sem aprovação
  assert.equal(await executarVigia(projeto, 'fases'), 'aguardando');

  aprovarFase(projeto, 'fases', 'ficou bom');
  loop = lerLoop(projeto, 'fases')!;
  assert.equal(loop.aprovacaoDeFase, undefined);
  assert.deepEqual(
    loop.fasesAprovadas?.map((d) => [d.fase, d.decisao, d.comentario]),
    [['Fundamentos', 'aprovada', 'ficou bom']],
  );
  assert.equal(await executarVigia(projeto, 'fases'), 'concluido', 'a última fase não pede aprovação: não há próxima');
});

test('pedir ajustes: vira uma etapa no fim da fase, as seguintes são renumeradas e a fase volta para a revisão', async () => {
  const { projeto, raiz } = repositorio();
  const specs = fs.mkdtempSync(path.join(raiz, 'specs-'));
  fs.mkdirSync(path.join(specs, '1-base'));
  fs.mkdirSync(path.join(specs, '2-telas'));
  fs.writeFileSync(path.join(specs, '1-base', '01-a.md'), '# A\n\n- [ ] fazer a\n');
  fs.writeFileSync(path.join(specs, '2-telas', '01-b.md'), '# B\n\n- [ ] fazer b\n');
  fs.writeFileSync(path.join(specs, '2-telas', '02-c.md'), '# C\n\n- [ ] fazer c\n');
  criarDeSpecs(projeto, 'ajusta', specs);
  fs.rmSync(specs, { recursive: true, force: true });
  ajustarGarantias(projeto, 'ajusta', { aprovarFases: true });

  assert.equal(await executarVigia(projeto, 'ajusta'), 'aguardando');
  assert.throws(() => pedirAjustes(projeto, 'ajusta', '  '), /descreva os ajustes/);
  const nova = pedirAjustes(projeto, 'ajusta', 'O botão de salvar precisa de confirmação.');
  assert.equal(nova.numero, 2);
  let loop = lerLoop(projeto, 'ajusta')!;
  assert.deepEqual(
    loop.fases.map((f) => f.etapas.map((e) => `${e.numero}:${e.spec}`)),
    [['1:01-a', `2:02-${nova.assunto}`], ['3:03-b', '4:04-c']],
  );
  // as specs prontas das etapas seguintes foram renomeadas junto
  const c = caminhos(projeto, 'ajusta');
  assert.ok(fs.existsSync(path.join(c.specs, '03-b', 'proposta.md')) && fs.existsSync(path.join(c.specs, '04-c', 'proposta.md')));
  assert.ok(!fs.existsSync(path.join(c.specs, '02-b')));

  assert.equal(await executarVigia(projeto, 'ajusta'), 'aguardando', 'entregou os ajustes e a fase voltou para a revisão');
  loop = lerLoop(projeto, 'ajusta')!;
  assert.equal(loop.totais.entregues, 2);
  assert.match(etapas(loop)[1].descricao, /O botão de salvar precisa de confirmação/);
  aprovarFase(projeto, 'ajusta');
  assert.equal(await executarVigia(projeto, 'ajusta'), 'concluido');
  loop = lerLoop(projeto, 'ajusta')!;
  assert.equal(loop.totais.entregues, 4);
  assert.deepEqual(
    loop.fasesAprovadas?.map((d) => d.decisao),
    ['ajustes', 'aprovada'],
  );
});
