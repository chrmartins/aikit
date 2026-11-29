import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { aprovar } from '../src/loops/controle.js';
import { entregues, etapas, lerLoop } from '../src/loops/loops.js';
import { planejarLoop } from '../src/loops/planejador.js';
import { executarVigia } from '../src/loops/vigia.js';
import { abrirProjeto, variosRepositorios } from '../src/projeto.js';
import { branchDoProjeto, caminhosNoRepositorio } from '../src/repositorios.js';
import { repositorio, semAprovacaoDeFase } from './apoio.js';

const git = (pasta: string, ...a: string[]) => execFileSync('git', a, { cwd: pasta, stdio: 'pipe' }).toString().trim();

/** Uma pasta (sem git) com dois repositórios dentro: api e web. */
function pastaComDois(raizComGit = false) {
  const { raiz: base } = repositorio(false);
  if (raizComGit) git(base, 'init', '-q', '-b', 'main');
  for (const nome of ['api', 'web']) {
    const r = path.join(base, nome);
    fs.mkdirSync(r);
    git(r, 'init', '-q', '-b', 'main');
    git(r, 'config', 'user.name', 'Teste');
    git(r, 'config', 'user.email', 'teste@exemplo.dev');
    fs.writeFileSync(path.join(r, 'README.md'), `# ${nome}\n`);
    git(r, 'add', '.');
    git(r, 'commit', '-qm', 'início');
  }
  fs.mkdirSync(path.join(base, 'docs'));
  return base;
}

test('abre uma pasta com vários repositórios: sem git na raiz, ou com um git ainda sem commits', () => {
  for (const raizComGit of [false, true]) {
    const base = pastaComDois(raizComGit);
    const p = abrirProjeto(base);
    assert.equal(p.raiz, base);
    assert.deepEqual(p.repositorios, ['api', 'web']);
    assert.ok(p.git && variosRepositorios(p));
    assert.equal(branchDoProjeto(p), 'main (2 repositórios)');
    // abrir uma subpasta que não é repositório leva à pasta de cima
    if (raizComGit) assert.deepEqual(abrirProjeto(path.join(base, 'docs')).repositorios, ['api', 'web']);
    // abrir um dos repositórios: projeto comum
    const api = abrirProjeto(path.join(base, 'api'));
    assert.equal(api.raiz, path.join(base, 'api'));
    assert.deepEqual(api.repositorios, ['.']);
  }
  assert.deepEqual(abrirProjeto(fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'aikit-vazio-')))).repositorios, []);
});

test('o escopo do loop é traduzido para cada repositório', () => {
  assert.deepEqual(caminhosNoRepositorio('api', []), { fora: false, todos: true, caminhos: [] });
  assert.deepEqual(caminhosNoRepositorio('api', ['.']), { fora: false, todos: true, caminhos: [] });
  assert.deepEqual(caminhosNoRepositorio('api', ['api/src', 'web/app']), { fora: false, todos: false, caminhos: ['src'] });
  assert.deepEqual(caminhosNoRepositorio('api', ['./api/']), { fora: false, todos: true, caminhos: [] });
  assert.equal(caminhosNoRepositorio('api', ['web/app', '.aikit/loops/x']).fora, true);
  assert.deepEqual(caminhosNoRepositorio('.', ['src']), { fora: false, todos: false, caminhos: ['src'] });
});

test('um loop numa pasta com vários repositórios: branch e commits em cada um', async () => {
  const base = pastaComDois();
  const projeto = abrirProjeto(base);
  process.env.AIKIT_FALSO_PASTAS = 'api,web';
  try {
    await planejarLoop(projeto, 'painel', 'Um painel que atravessa backend e frontend');
    aprovar(projeto, 'painel');
    semAprovacaoDeFase(projeto, 'painel');
    assert.equal(await executarVigia(projeto, 'painel'), 'concluido');
  } finally {
    delete process.env.AIKIT_FALSO_PASTAS;
  }
  const loop = lerLoop(projeto, 'painel')!;
  assert.equal(entregues(loop), etapas(loop).length);
  for (const e of etapas(loop)) assert.match(e.commit ?? '', /^api@[0-9a-f]{7} web@[0-9a-f]{7}$/);
  for (const nome of ['api', 'web']) {
    const r = path.join(base, nome);
    assert.equal(git(r, 'branch', '--show-current'), 'aikit/painel', `${nome} está na branch do loop`);
    const commits = git(r, 'log', '--format=%s').split('\n');
    assert.equal(commits.filter((c) => c.startsWith('feat(')).length, etapas(loop).length, `${nome} recebeu um commit por etapa`);
    assert.equal(git(r, 'log', 'main', '--format=%s'), 'início', `a main de ${nome} não foi tocada`);
    assert.equal(git(r, 'status', '--short'), '', `${nome} ficou limpo`);
  }
  // a pasta do loop fica na raiz, fora dos repositórios: a proposta não tem onde ser commitada
  assert.ok(fs.existsSync(path.join(base, '.aikit', 'loops', 'painel', 'loop.json')));
  assert.equal(loop.totais.commits, etapas(loop).length * 2);
});

test('segredo num dos repositórios: nenhum dos dois commita', async () => {
  const base = pastaComDois();
  const projeto = abrirProjeto(base);
  await planejarLoop(projeto, 'seg', 'objetivo');
  aprovar(projeto, 'seg');
  semAprovacaoDeFase(projeto, 'seg');
  process.env.AIKIT_FALSO_PASTAS = 'api,web';
  fs.writeFileSync(path.join(base, 'web', '.env'), 'TOKEN=1\n');
  try {
    assert.equal(await executarVigia(projeto, 'seg'), 'aguardando');
  } finally {
    delete process.env.AIKIT_FALSO_PASTAS;
  }
  const loop = lerLoop(projeto, 'seg')!;
  assert.match(loop.ultimaExecucao?.motivo ?? '', /web\/\.env/);
  assert.equal(git(path.join(base, 'api'), 'log', '--format=%s'), 'início', 'api não commitou sozinho');
  assert.equal(git(path.join(base, 'web'), 'log', '--format=%s'), 'início');
});
