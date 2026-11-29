import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AGENTES } from '../src/agentes/agentes.js';
import { arquivoDeConfig } from '../src/config.js';
import { caminhos, criarDeSpecs, etapas, gravarLoop, lerLoop } from '../src/loops/loops.js';
import { temCriterios } from '../src/loops/qualidade.js';
import { executarVigia } from '../src/loops/vigia.js';
import { gravarJson } from '../src/util/arquivos.js';
import { ARQUIVO_DE_TESTE, branchAtual, TESTE_DESATIVADO } from '../src/util/git.js';
import { repositorio } from './apoio.js';

/** Um loop de specs prontas com N etapas, num repositório novo. */
function loopDeSpecs(nome: string, etapasDoLoop = 1) {
  const r = repositorio();
  const specs = fs.mkdtempSync(path.join(r.raiz, 'specs-'));
  for (let i = 1; i <= etapasDoLoop; i++) fs.writeFileSync(path.join(specs, `0${i}-etapa.md`), `# Etapa ${i}\n\n- [ ] fazer a etapa ${i}\n`);
  criarDeSpecs(r.projeto, nome, specs);
  // a pasta de specs de origem não faz parte do projeto
  fs.rmSync(specs, { recursive: true, force: true });
  return r;
}

/** Roda com variáveis do agente falso e as limpa no fim. */
async function com<T>(variaveis: Record<string, string>, fazer: () => Promise<T>): Promise<T> {
  Object.assign(process.env, variaveis);
  try {
    return await fazer();
  } finally {
    for (const k of Object.keys(variaveis)) delete process.env[k];
  }
}

test('loop novo: branch própria, critérios, teste na entrega e revisão aprovada', async () => {
  const { projeto, log } = loopDeSpecs('com-qualidade', 2);
  const loop = lerLoop(projeto, 'com-qualidade')!;
  assert.deepEqual(loop.config.qualidade, { criterios: true, revisar: true, exigirTestes: false });
  assert.equal(loop.config.branch, 'aikit/com-qualidade');
  assert.equal(loop.config.aprovarFases, true, 'loops novos param no fim de cada fase');
  assert.equal(await executarVigia(projeto, 'com-qualidade'), 'concluido');
  assert.equal(branchAtual(projeto.raiz), 'aikit/com-qualidade');
  assert.doesNotMatch(log('log', 'main', '--format=%s'), /feat\(/, 'a main não recebe os commits do loop');
  assert.match(log('log', '--format=%s'), /feat\(/);
  for (const e of etapas(lerLoop(projeto, 'com-qualidade')!)) {
    const revisar = e.passos?.find((p) => p.id === 'revisar');
    assert.equal(revisar?.situacao, 'ok');
    assert.match(revisar?.detalhe ?? '', /aprovada/);
    assert.match(e.passos?.find((p) => p.id === 'aplicar')?.detalhe ?? '', /1 teste\(s\)/);
  }
});

test('a revisão pede um ajuste: vira tarefa, é aplicada e verificada antes de arquivar', async () => {
  const { projeto } = loopDeSpecs('revisado');
  assert.equal(await com({ AIKIT_FALSO_REVISAO: 'ajustes' }, () => executarVigia(projeto, 'revisado')), 'concluido');
  const e = etapas(lerLoop(projeto, 'revisado')!)[0];
  const revisar = e.passos?.find((p) => p.id === 'revisar');
  assert.equal(revisar?.situacao, 'aviso');
  assert.match(revisar?.detalhe ?? '', /aprovada após 1 ajuste/);
  const tarefas = fs.readFileSync(path.join(caminhos(projeto, 'revisado').arquivo, e.spec, 'tarefas.md'), 'utf8');
  assert.match(tarefas, /## Revisão 1\n\n- \[x\] R1\.1 Cobrir o caso vazio/);
});

test('entrega sem teste: avisa por padrão e falha com exigirTestes', async () => {
  const { projeto } = loopDeSpecs('sem-teste');
  assert.equal(await com({ AIKIT_FALSO_SEM_TESTE: '1' }, () => executarVigia(projeto, 'sem-teste')), 'concluido');
  const aplicar = etapas(lerLoop(projeto, 'sem-teste')!)[0].passos?.find((p) => p.id === 'aplicar');
  assert.equal(aplicar?.situacao, 'aviso');
  assert.match(aplicar?.detalhe ?? '', /nenhum teste novo ou alterado/);

  const outro = loopDeSpecs('exige-teste');
  const loop = lerLoop(outro.projeto, 'exige-teste')!;
  loop.config.qualidade = { criterios: true, revisar: false, exigirTestes: true };
  gravarLoop(outro.projeto, loop);
  assert.equal(await com({ AIKIT_FALSO_SEM_TESTE: '1' }, () => executarVigia(outro.projeto, 'exige-teste')), 'falhou');
  assert.match(lerLoop(outro.projeto, 'exige-teste')!.ultimaExecucao?.motivo ?? '', /nenhum teste novo ou alterado/);
});

test('teste desativado para passar derruba a entrega', async () => {
  const { projeto } = loopDeSpecs('desativou');
  assert.equal(await com({ AIKIT_FALSO_DESATIVAR_TESTE: '1' }, () => executarVigia(projeto, 'desativou')), 'falhou');
  assert.match(lerLoop(projeto, 'desativou')!.ultimaExecucao?.motivo ?? '', /teste desativado ou isolado/);
});

test('segredo no commit: nada é commitado e o loop espera uma pessoa', async () => {
  const { projeto, log } = loopDeSpecs('segredo');
  fs.writeFileSync(path.join(projeto.raiz, '.env'), 'API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz0123456789ABCD\n');
  assert.equal(await executarVigia(projeto, 'segredo'), 'aguardando');
  const fim = lerLoop(projeto, 'segredo')!.ultimaExecucao;
  assert.match(fim?.motivo ?? '', /possível segredo no commit: \.env/);
  assert.match(fim?.oQueFazer ?? '', /\.gitignore/);
  assert.doesNotMatch(log('log', '--all', '--name-only', '--format='), /^\.env$/m, 'o .env não entrou em nenhum commit');
  assert.equal(log('diff', '--cached', '--name-only').trim(), '', 'o índice ficou limpo');
});

test('loop antigo (sem qualidade nem branch) continua como antes', async () => {
  const { projeto } = loopDeSpecs('antigo');
  const loop = lerLoop(projeto, 'antigo')!;
  delete loop.config.qualidade;
  delete loop.config.branch;
  gravarLoop(projeto, loop);
  assert.equal(await com({ AIKIT_FALSO_SEM_TESTE: '1' }, () => executarVigia(projeto, 'antigo')), 'concluido');
  assert.equal(branchAtual(projeto.raiz), 'main');
  const e = etapas(lerLoop(projeto, 'antigo')!)[0];
  assert.equal(e.passos?.find((p) => p.id === 'revisar')?.situacao, 'pulado');
  assert.equal(e.passos?.find((p) => p.id === 'aplicar')?.situacao, 'ok');
});

test('critérios, arquivos de teste e testes desativados: reconhecimento', () => {
  const dir = fs.mkdtempSync(path.join(repositorio().raiz, 'spec-'));
  fs.writeFileSync(path.join(dir, 'proposta.md'), '# X\n\nsem critérios\n');
  assert.equal(temCriterios(dir), false);
  fs.writeFileSync(path.join(dir, 'tarefas.md'), '## Critérios de aceite\n\n- **CA-1** Dado…\n');
  assert.equal(temCriterios(dir), true);
  for (const a of ['src/a.test.ts', 'web/__tests__/b.tsx', 'src/test/java/x/UsuarioTest.java', 'app/test_login.py', 'pkg/x_test.go', 'tests/e2e/login.spec.js'])
    assert.ok(ARQUIVO_DE_TESTE.test(a), a);
  for (const a of ['src/teste.ts', 'src/contest.ts', 'README.md']) assert.ok(!ARQUIVO_DE_TESTE.test(a), a);
  for (const l of ["it.skip('x', () => {})", 'describe.only("y", () => {})', '  @Disabled', 'xit("z")', '@pytest.mark.skip(reason="x")'])
    assert.ok(TESTE_DESATIVADO.test(l), l);
  assert.ok(!TESTE_DESATIVADO.test("it('skips nothing', () => {})"));
});

test('bloqueios do projeto chegam a cada agente', () => {
  const { projeto } = repositorio();
  gravarJson(arquivoDeConfig(projeto), { seguranca: { comandos: ['psql'], arquivos: ['config/producao.yml'], urls: ['https://api.producao.com/v1'] } });
  const pedido = { prompt: 'x', tarefa: 'aplicar', raiz: projeto.raiz, seguranca: { comandos: ['psql'], arquivos: ['config/producao.yml'], urls: ['https://api.producao.com/v1'] } };
  const claude = AGENTES.claude.argumentos(pedido);
  for (const esperado of ['Bash(psql:*)', 'Bash(git rebase:*)', 'Bash(sudo:*)', 'Read(**/.env)', 'Edit(**/config/producao.yml)', 'WebFetch(domain:api.producao.com)'])
    assert.ok(claude.includes(esperado), esperado);
  const copilot = AGENTES.copilot.argumentos(pedido);
  const negar = copilot.find((a) => a.startsWith('--deny-tool='))!;
  for (const esperado of ['shell(psql:*)', 'read(.env)', 'write(config/producao.yml)']) assert.ok(negar.includes(esperado), esperado);
  assert.ok(!negar.includes('*.pem'), 'o Copilot não aceita curinga em caminho');
  assert.ok(copilot.includes('--deny-url=https://api.producao.com/v1'));
  const codex = AGENTES.codex.argumentos(pedido);
  assert.match(codex[codex.length - 1], /`psql`[\s\S]*`config\/producao\.yml`[\s\S]*`https:\/\/api\.producao\.com\/v1`/);
});
