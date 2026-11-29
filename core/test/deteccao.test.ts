import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { arquivoDeConfig, criarConfigDoProjeto, lerConfig } from '../src/config.js';
import { detectarProjeto, esteiraSugerida } from '../src/deteccao.js';
import { esquecerProjeto, projetosRecentes, registrarProjeto, ultimoProjeto } from '../src/recentes.js';
import { repositorio } from './apoio.js';

const escrever = (raiz: string, arquivo: string, conteudo = '') => {
  fs.mkdirSync(path.dirname(path.join(raiz, arquivo)), { recursive: true });
  fs.writeFileSync(path.join(raiz, arquivo), conteudo);
};

test('detecta a esteira de projetos Node, Java, Python e de um repositório com backend e frontend', () => {
  const { raiz } = repositorio();
  escrever(raiz, 'node/package.json', JSON.stringify({ scripts: { test: 'vitest run', 'test:e2e': 'playwright test' } }));
  escrever(raiz, 'node/pnpm-lock.yaml');
  escrever(raiz, 'api/pom.xml', '<project/>');
  escrever(raiz, 'api/mvnw');
  escrever(raiz, 'app/build.gradle.kts');
  escrever(raiz, 'app/gradlew');
  escrever(raiz, 'ia/pyproject.toml');
  escrever(raiz, 'vazio/package.json', JSON.stringify({ scripts: { test: 'echo "Error: no test specified" && exit 1' } }));
  const d = detectarProjeto(raiz);
  assert.deepEqual(
    d.map((x) => [x.pasta, x.stack, x.unitarios, x.funcionais]),
    [
      ['api', 'Java (Maven)', './mvnw -q test', undefined],
      ['app', 'JVM (Gradle)', './gradlew test', undefined],
      ['ia', 'Python (pytest)', 'pytest -q', undefined],
      ['node', 'Node (pnpm)', 'pnpm test', 'pnpm run test:e2e'],
    ],
  );
  const esteira = esteiraSugerida(d)!;
  assert.deepEqual(
    esteira.estagios.map((e) => [e.tipo, e.paralelo ?? false, e.suites.map((s) => `${s.pasta}: ${s.comando}`)]),
    [
      ['unitario', true, ['api: ./mvnw -q test', 'app: ./gradlew test', 'ia: pytest -q', 'node: pnpm test']],
      ['funcional', false, ['node: pnpm run test:e2e']],
    ],
  );
});

test('a raiz manda: um projeto Node na raiz não desce para as subpastas', () => {
  const { raiz } = repositorio();
  escrever(raiz, 'package.json', JSON.stringify({ scripts: { test: 'node --test' } }));
  escrever(raiz, 'docs/pom.xml', '<project/>');
  assert.deepEqual(
    detectarProjeto(raiz).map((x) => [x.pasta, x.unitarios]),
    [['.', 'npm test']],
  );
});

test('criar a config do projeto: com a esteira detectada, ou o exemplo quando nada é reconhecido', async () => {
  const com = repositorio();
  escrever(com.raiz, 'pom.xml', '<project/>');
  const r = await criarConfigDoProjeto(com.projeto);
  assert.equal(r.origem, 'deteccao');
  assert.match(r.descricao, /Java \(Maven\)/);
  assert.equal(lerConfig(com.projeto).esteira?.estagios[0].suites[0].comando, 'mvn -q test');
  assert.equal((await criarConfigDoProjeto(com.projeto)).criado, false, 'não sobrescreve');

  const sem = repositorio();
  const exemplo = await criarConfigDoProjeto(sem.projeto);
  assert.equal(exemplo.origem, 'exemplo');
  assert.ok(fs.existsSync(arquivoDeConfig(sem.projeto)));
});

test('projetos recentes: o último aberto primeiro, sem repetir, e tirar da lista', () => {
  const a = repositorio();
  const b = repositorio();
  registrarProjeto(a.raiz);
  registrarProjeto(b.raiz);
  registrarProjeto(a.raiz);
  const lista = projetosRecentes();
  assert.deepEqual(
    lista.map((p) => p.raiz),
    [a.raiz, b.raiz],
  );
  assert.ok(lista[0].git && lista[0].branch === 'main' && lista[0].loops === 0);
  assert.equal(ultimoProjeto(), a.raiz);
  esquecerProjeto(a.raiz);
  assert.deepEqual(
    projetosRecentes().map((p) => p.raiz),
    [b.raiz],
  );
});
