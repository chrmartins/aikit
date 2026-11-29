import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatarMoeda } from '../src/moeda.ts';

test('milhar, centavos e zero', () => {
  assert.equal(formatarMoeda(1234.5), 'R$ 1.234,50');
  assert.equal(formatarMoeda(0), 'R$ 0,00');
  assert.equal(formatarMoeda(1000000), 'R$ 1.000.000,00');
  assert.equal(formatarMoeda(999.99), 'R$ 999,99');
});

test('negativos e arredondamento', () => {
  assert.equal(formatarMoeda(-10), '-R$ 10,00');
  assert.equal(formatarMoeda(-1234.567), '-R$ 1.234,57');
  assert.equal(formatarMoeda(0.005), 'R$ 0,01');
});

test('valores inválidos', () => {
  for (const v of [Number.NaN, Number.POSITIVE_INFINITY, '10', undefined]) assert.throws(() => formatarMoeda(v as number), TypeError);
});
