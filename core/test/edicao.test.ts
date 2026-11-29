import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { ajustarGarantias, aprovar } from '../src/loops/controle.js';
import { editarPlano } from '../src/loops/edicao.js';
import { caminhos, criarDeSpecs, etapas, gravarLoop, lerLoop } from '../src/loops/loops.js';
import { planejarLoop } from '../src/loops/planejador.js';
import { executarVigia } from '../src/loops/vigia.js';
import { repositorio } from './apoio.js';

/** Um loop de specs prontas em duas fases: Base (a, b) e Telas (c, d). */
function loopEmDuasFases(nome: string) {
  const r = repositorio();
  const specs = fs.mkdtempSync(path.join(r.raiz, 'specs-'));
  fs.mkdirSync(path.join(specs, '1-base'));
  fs.mkdirSync(path.join(specs, '2-telas'));
  for (const [pasta, arquivo, titulo] of [
    ['1-base', '01-a.md', 'A'],
    ['1-base', '02-b.md', 'B'],
    ['2-telas', '01-c.md', 'C'],
    ['2-telas', '02-d.md', 'D'],
  ])
    fs.writeFileSync(path.join(specs, pasta, arquivo), `# ${titulo}\n\n- [ ] fazer ${titulo}\n`);
  criarDeSpecs(r.projeto, nome, specs);
  fs.rmSync(specs, { recursive: true, force: true });
  return r;
}

const resumo = (nome: string, projeto: ReturnType<typeof repositorio>['projeto']) =>
  lerLoop(projeto, nome)!.fases.map((f) => `${f.nome}: ${f.etapas.map((e) => `${e.numero}.${e.titulo}`).join(' ')}`);

test('incluir, editar, mover e remover etapas pendentes: renumera e renomeia as specs', () => {
  const { projeto } = loopEmDuasFases('editavel');
  const c = caminhos(projeto, 'editavel');

  editarPlano(projeto, 'editavel', { tipo: 'adicionarEtapa', fase: 0, posicao: 1, titulo: 'Autenticação', descricao: 'Login com e-mail e senha.' });
  assert.deepEqual(resumo('editavel', projeto), ['Base: 1.A 2.Autenticação 3.B', 'Telas: 4.C 5.D']);
  // as specs prontas que mudaram de número foram renomeadas
  for (const s of ['01-a', '03-b', '04-c', '05-d']) assert.ok(fs.existsSync(path.join(c.specs, s, 'proposta.md')), s);

  editarPlano(projeto, 'editavel', { tipo: 'moverEtapa', etapa: 5, fase: 0, posicao: 0 });
  assert.deepEqual(resumo('editavel', projeto), ['Base: 1.D 2.A 3.Autenticação 4.B', 'Telas: 5.C']);
  assert.match(fs.readFileSync(path.join(c.specs, '01-d', 'proposta.md'), 'utf8'), /# D/);

  editarPlano(projeto, 'editavel', { tipo: 'editarEtapa', etapa: 3, titulo: 'Autenticação com JWT' });
  editarPlano(projeto, 'editavel', { tipo: 'removerEtapa', etapa: 4 });
  assert.deepEqual(resumo('editavel', projeto), ['Base: 1.D 2.A 3.Autenticação com JWT', 'Telas: 4.C']);
  const removidas = fs.readdirSync(path.join(c.specs, 'removidas'));
  assert.ok(removidas.some((r) => r.startsWith('04-b-')), 'a spec removida foi guardada, não apagada');

  const loop = lerLoop(projeto, 'editavel')!;
  assert.equal(loop.historicoDoPlano?.length, 4);
  assert.match(loop.historicoDoPlano![1].descricao, /etapa "D" movida para a posição 1 da fase "Base"/);
  assert.match(fs.readFileSync(c.plano, 'utf8'), /Autenticação com JWT/, 'o plano.md acompanha');
});

test('fases: incluir, renomear e remover', () => {
  const { projeto } = loopEmDuasFases('fases');
  editarPlano(projeto, 'fases', { tipo: 'adicionarFase', nome: 'Entrega' });
  editarPlano(projeto, 'fases', { tipo: 'adicionarEtapa', fase: 2, titulo: 'README' });
  editarPlano(projeto, 'fases', { tipo: 'renomearFase', fase: 1, nome: 'Interface' });
  assert.deepEqual(resumo('fases', projeto), ['Base: 1.A 2.B', 'Interface: 3.C 4.D', 'Entrega: 5.README']);
  assert.throws(() => editarPlano(projeto, 'fases', { tipo: 'adicionarFase', nome: 'Base' }), /já existe uma fase "Base"/);
  editarPlano(projeto, 'fases', { tipo: 'removerFase', fase: 1 });
  assert.deepEqual(resumo('fases', projeto), ['Base: 1.A 2.B', 'Entrega: 3.README']);
});

test('o que já aconteceu não muda: entregues e a etapa em andamento ficam travadas', async () => {
  const { projeto } = loopEmDuasFases('travado');
  ajustarGarantias(projeto, 'travado', { aprovarFases: true });
  assert.equal(await executarVigia(projeto, 'travado'), 'aguardando', 'parou na revisão da fase Base');

  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'removerEtapa', etapa: 1 }), /já foi entregue/);
  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'editarEtapa', etapa: 2, titulo: 'X' }), /já foi entregue/);
  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'adicionarEtapa', fase: 0, posicao: 0, titulo: 'Antes de tudo' }), /entram depois da etapa 2/);
  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'moverEtapa', etapa: 3, fase: 0, posicao: 0 }), /entram depois da etapa 2/);
  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'removerFase', fase: 0 }), /já foi entregue/);
  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'adicionarFase', nome: 'Zero', depoisDe: -1 }), /fases novas entram depois/);
  // no fim de uma fase entregue ainda pode entrar etapa, e a fase seguinte pode mudar à vontade
  editarPlano(projeto, 'travado', { tipo: 'adicionarEtapa', fase: 0, titulo: 'Revisar o modelo' });
  editarPlano(projeto, 'travado', { tipo: 'removerEtapa', etapa: 5 });
  assert.deepEqual(resumo('travado', projeto), ['Base: 1.A 2.B 3.Revisar o modelo', 'Telas: 4.C']);

  // a etapa em andamento também fica travada
  const loop = lerLoop(projeto, 'travado')!;
  loop.iteracao = { numero: 9, etapa: 4, inicio: new Date().toISOString(), commitInicial: '', passoAtual: 3, passos: [] };
  gravarLoop(projeto, loop);
  assert.throws(() => editarPlano(projeto, 'travado', { tipo: 'removerEtapa', etapa: 4 }), /está em andamento/);
});

test('rascunho editado antes de aprovar e loop concluído que ganha etapa volta a ter o que fazer', async () => {
  const { projeto } = repositorio();
  await planejarLoop(projeto, 'rascunho', 'Um app de demonstração');
  editarPlano(projeto, 'rascunho', { tipo: 'removerEtapa', etapa: 3 });
  editarPlano(projeto, 'rascunho', { tipo: 'removerFase', fase: 1 });
  assert.equal(etapas(lerLoop(projeto, 'rascunho')!).length, 2);
  assert.equal(lerLoop(projeto, 'rascunho')!.status, 'rascunho');
  aprovar(projeto, 'rascunho');
  assert.equal(await executarVigia(projeto, 'rascunho'), 'concluido');
  editarPlano(projeto, 'rascunho', { tipo: 'adicionarEtapa', fase: 0, titulo: 'Uma etapa a mais' });
  assert.equal(lerLoop(projeto, 'rascunho')!.status, 'pausado');
  assert.equal(await executarVigia(projeto, 'rascunho'), 'concluido');
  assert.equal(lerLoop(projeto, 'rascunho')!.totais.entregues, 3);
  assert.throws(() => editarPlano(projeto, 'rascunho', { tipo: 'removerEtapa', etapa: 3 }), /já foi entregue/);
});
