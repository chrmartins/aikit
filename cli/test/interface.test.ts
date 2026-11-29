import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerArgumentos } from '../../core/src/args.js';
import { casa, termosDe } from '../src/ui/menu/busca.js';
import { corDoDegrade } from '../src/ui/menu/logo.js';
import { duracao, duracaoCurta, kebab, usd } from '../../core/src/util/formato.js';

test('busca: todos os termos, sem acento, em grupo + item', () => {
  const grupo = { titulo: 'Testes', palavras: ['esteira'] };
  const item = { nome: 'testes unitários', descricao: 'Roda backend e frontend' };
  assert.ok(casa(item, grupo, termosDe('esteira unitarios')));
  assert.ok(casa(item, grupo, termosDe('UNITÁRIOS')));
  assert.ok(!casa(item, grupo, termosDe('esteira loop')));
});

test('formatos', () => {
  assert.equal(duracao(13_341_000), '3h42m21s');
  assert.equal(duracao(4_000), '0m04s');
  assert.equal(duracaoCurta(2_000), '2s');
  assert.equal(duracaoCurta(75_000), '1m15s');
  assert.equal(usd(14.87), 'US$ 14,87');
  assert.equal(kebab('Repositório de Lançamentos!'), 'repositorio-de-lancamentos');
  assert.equal(corDoDegrade(0, 10, ['#000000', '#ffffff']), '#000000');
});

test('argumentos', () => {
  const a = lerArgumentos(['loops:new', '--nome=x', '--objetivo', 'fazer algo', '-y']);
  assert.equal(a.comando, 'loops:new');
  assert.deepEqual(a.opcoes, { nome: 'x', objetivo: 'fazer algo', yes: true });
});
