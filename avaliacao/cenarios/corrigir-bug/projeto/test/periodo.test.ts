import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diasDoPeriodo, ultimoDiaDoMes } from '../src/periodo.ts';

test('um mês inteiro tem todos os dias do mês', () => {
  assert.equal(diasDoPeriodo(new Date('2026-04-01T00:00:00Z'), new Date('2026-04-30T00:00:00Z')), 30);
});

test('último dia de abril', () => {
  assert.equal(ultimoDiaDoMes(new Date('2026-04-15T00:00:00Z')), 30);
});
