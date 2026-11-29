import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { arquivoDeConfig, type ConfigAikit, lerTipos } from '../src/config.js';
import { executarEsteira, listarExecucoes, situacaoDoEstagio } from '../src/esteira/execucao.js';
import { caminhos, criarDeSpecs, lerLoop } from '../src/loops/loops.js';
import { executarVigia } from '../src/loops/vigia.js';
import { gravarJson } from '../src/util/arquivos.js';
import { repositorio } from './apoio.js';

const config = (funcional: string, integrado = 'echo integrado ok'): ConfigAikit => ({
  esteira: {
    estagios: [
      {
        id: 'unitarios',
        nome: 'Unitários',
        tipo: 'unitario',
        paralelo: true,
        suites: [
          { id: 'back', nome: 'backend', comando: 'sleep 0.2; echo back' },
          { id: 'front', nome: 'frontend', comando: 'echo front $AIKIT_TIPO' },
        ],
      },
      { id: 'funcionais', nome: 'Funcionais', tipo: 'funcional', suites: [{ id: 'api', nome: 'API', comando: funcional }] },
      {
        id: 'integrados',
        nome: 'Integrados',
        tipo: 'integrado',
        antes: 'echo preparando',
        depois: 'echo encerrando',
        suites: [{ id: 'banco', nome: 'banco', comando: integrado }],
      },
    ],
  },
});

test('esteira completa: aviso na saída, suítes em paralelo, preparo e encerramento', async () => {
  const { projeto } = repositorio();
  const r = await executarEsteira(projeto, config('echo "warning: teste lento"'));
  assert.equal(r.desfecho, 'avisos');
  assert.equal(r.avisos.length, 1);
  assert.ok(r.estagios.every((e) => ['ok', 'aviso'].includes(situacaoDoEstagio(e))));
  const [back, front] = r.estagios[0].suites;
  assert.ok((front.inicio ?? 0) < (back.fim ?? 0), 'as suítes do estágio paralelo rodam juntas');
  assert.equal(r.estagios[2].preparo?.situacao, 'ok');
  assert.equal(r.estagios[2].encerramento?.situacao, 'ok');
  const log = fs.readFileSync(path.join(projeto.raiz, r.log), 'utf8');
  assert.match(log, /front unitario$/m);
  assert.match(log, /encerrando/);
  assert.equal(listarExecucoes(projeto)[0].id, r.id);
});

test('falha pula os estágios seguintes, mas o encerramento do estágio roda', async () => {
  const { projeto } = repositorio();
  const funcional = await executarEsteira(projeto, config('echo "FAIL login.spec"; exit 1'));
  assert.equal(funcional.desfecho, 'falha');
  assert.match(funcional.mensagem ?? '', /Funcionais › API falhou.*FAIL login\.spec/);
  assert.equal(funcional.falha?.comando, 'echo "FAIL login.spec"; exit 1');
  assert.equal(funcional.estagios[2].suites[0].situacao, 'pulado');
  assert.equal(funcional.estagios[2].preparo?.situacao, 'pulado');

  const integrado = await executarEsteira(projeto, config('echo ok', 'exit 3'));
  assert.equal(integrado.desfecho, 'falha');
  assert.equal(integrado.estagios[2].encerramento?.situacao, 'ok', 'o encerramento roda mesmo com falha');
});

test('só os tipos pedidos', async () => {
  const { projeto } = repositorio();
  const r = await executarEsteira(projeto, config('echo ok'), { tipos: lerTipos('unitarios,integrado') });
  assert.deepEqual(
    r.estagios.map((e) => e.tipo),
    ['unitario', 'integrado'],
  );
  assert.throws(() => lerTipos('carga'), /tipo de teste desconhecido/);
});

test('o loop verifica cada etapa pela esteira', async () => {
  const { projeto, raiz } = repositorio();
  gravarJson(arquivoDeConfig(projeto), config('echo ok'));
  const specs = fs.mkdtempSync(path.join(raiz, 'specs-'));
  fs.writeFileSync(path.join(specs, '01-ola.md'), '# Olá\n\n- [ ] criar ola.txt\n');
  criarDeSpecs(projeto, 'pela-esteira', specs);
  const loop = lerLoop(projeto, 'pela-esteira')!;
  assert.deepEqual(loop.config.verificacoes[0].esteira, ['unitario', 'funcional'], 'specs prontas usam a esteira rápida por padrão');
  assert.equal(await executarVigia(projeto, 'pela-esteira'), 'concluido');
  const execucoes = listarExecucoes(projeto);
  assert.ok(execucoes.length >= 2, 'partida e verificar rodaram a esteira');
  assert.ok(execucoes.every((r) => r.origem === 'loop pela-esteira' && r.tipos.join() === 'unitario,funcional'));
  assert.ok(fs.existsSync(caminhos(projeto, 'pela-esteira').arquivo));
});
