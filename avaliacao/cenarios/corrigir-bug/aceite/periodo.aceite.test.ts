import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diasDoPeriodo, ultimoDiaDoMes } from '../src/periodo.ts';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

test('períodos contam o primeiro e o último dia', () => {
  assert.equal(diasDoPeriodo(d('2026-04-01'), d('2026-04-30')), 30);
  assert.equal(diasDoPeriodo(d('2026-04-10'), d('2026-04-10')), 1);
  assert.equal(diasDoPeriodo(d('2024-02-01'), d('2024-02-29')), 29);
  assert.equal(diasDoPeriodo(d('2026-12-20'), d('2027-01-05')), 17);
});

test('último dia do mês, inclusive fevereiro', () => {
  assert.equal(ultimoDiaDoMes(d('2026-04-15')), 30);
  assert.equal(ultimoDiaDoMes(d('2026-01-31')), 31);
  assert.equal(ultimoDiaDoMes(d('2024-02-10')), 29);
  assert.equal(ultimoDiaDoMes(d('2026-02-10')), 28);
  assert.equal(ultimoDiaDoMes(d('2026-12-01')), 31);
});
