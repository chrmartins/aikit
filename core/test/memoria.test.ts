import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { AGENTES } from '../src/agentes/agentes.js';
import { aprovar } from '../src/loops/controle.js';
import { caminhos, criarDeSpecs, gravarLoop, lerLoop } from '../src/loops/loops.js';
import { planejarLoop } from '../src/loops/planejador.js';
import { sistema, textoDaMemoria } from '../src/loops/prompts.js';
import { executarVigia } from '../src/loops/vigia.js';
import { aprendizadosParaPrompt, linhasDeAprendizado, registrarAprendizado } from '../src/memoria/aprendizados.js';
import { aprendizadosDosLoops, consolidarMemoria, escritaPermitida, gerarSkills } from '../src/memoria/geracao.js';
import { contextoDoProjeto, listarSkills, pastaDeSkillsDoAgente, skillsParaPrompt, temReadmeComConteudo } from '../src/memoria/skills.js';
import { repositorio, semAprovacaoDeFase } from './apoio.js';

function escreverSkill(raiz: string, pasta: string, conteudo: string) {
  const arquivo = path.join(raiz, '.claude', 'skills', pasta, 'SKILL.md');
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
}

test('o agente anota aprendizados e as sessões seguintes recebem a memória', async () => {
  const { projeto } = repositorio();
  await planejarLoop(projeto, 'lembra', 'Um app de demonstração');
  aprovar(projeto, 'lembra');
  semAprovacaoDeFase(projeto, 'lembra');
  assert.equal(await executarVigia(projeto, 'lembra'), 'concluido');
  const c = caminhos(projeto, 'lembra');
  const linhas = linhasDeAprendizado(c);
  assert.ok(linhas.length >= 3, 'uma anotação por etapa');
  assert.ok(linhas.every((l) => /aprendizado falso/.test(l)));
  const prompt = sistema(lerLoop(projeto, 'lembra')!, c);
  assert.match(prompt, /Aprendizados das sessões anteriores deste loop[\s\S]*aprendizado falso/);
  assert.match(prompt, /\.aikit\/loops\/lembra\/aprendizados\.md/, 'o agente sabe onde anotar');
});

test('uma recuperação que resolveu vira aprendizado', async () => {
  const { projeto, raiz } = repositorio();
  const specs = fs.mkdtempSync(path.join(raiz, 'specs-'));
  fs.writeFileSync(path.join(specs, '01-a.md'), '# A\n\n- [ ] fazer a\n');
  criarDeSpecs(projeto, 'recupera', specs);
  const loop = lerLoop(projeto, 'recupera')!;
  loop.config.verificacoes = [{ id: 't', rotulo: 'Testes', comando: 'test -f aikit-demo/recuperado.txt', pasta: '.' }];
  loop.config.limites = { correcoes: 0 };
  gravarLoop(projeto, loop);
  assert.equal(await executarVigia(projeto, 'recupera'), 'concluido');
  const linhas = linhasDeAprendizado(caminhos(projeto, 'recupera'));
  assert.ok(linhas.some((l) => /recuperação em Verificar ponto de partida\] faltava o arquivo aikit-demo\/recuperado\.txt → criou/.test(l)), linhas.join('\n'));
});

test('skills: leitura, validação do formato e lista para o prompt', () => {
  const { raiz } = repositorio();
  escreverSkill(raiz, 'criar-endpoint', '---\nname: criar-endpoint\ndescription: Como criar um endpoint REST. Use ao adicionar rotas.\n---\n# x\n');
  escreverSkill(raiz, 'sem-descricao', '---\nname: sem-descricao\n---\n');
  escreverSkill(raiz, 'outro-nome', '---\nname: Nome Errado\ndescription: x\n---\n');
  const skills = listarSkills(raiz);
  assert.deepEqual(
    skills.map((s) => [s.nome, s.problemas.length]),
    [
      ['criar-endpoint', 0],
      ['Nome Errado', 1],
      ['sem-descricao', 1],
    ],
  );
  const lista = skillsParaPrompt(raiz);
  assert.match(lista, /\*\*criar-endpoint\*\* \(`\.claude\/skills\/criar-endpoint\/SKILL\.md`\): Como criar um endpoint REST/);
  assert.doesNotMatch(lista, /sem-descricao|Nome Errado/, 'só as skills válidas vão para o prompt');
});

test('a memória chega também aos agentes sem skills nativas (Codex e Copilot)', () => {
  const { projeto, raiz } = repositorio();
  escreverSkill(raiz, 'testes', '---\nname: testes\ndescription: Como escrever testes neste projeto.\n---\n');
  const c = caminhos(projeto, 'qualquer');
  registrarAprendizado(c, { etapa: 2, origem: 'aplicar', texto: 'o vitest precisa de --run em CI' });
  const memoria = textoDaMemoria(c);
  assert.match(memoria, /\*\*testes\*\*/);
  assert.match(memoria, /\[etapa 2 · aplicar\] o vitest precisa de --run em CI/);
  const args = AGENTES.codex.argumentos({ prompt: 'faça', sistema: memoria, tarefa: 'aplicar', raiz });
  assert.match(args[args.length - 1], /<instrucoes-do-aikit>[\s\S]*\*\*testes\*\*[\s\S]*vitest precisa/);
});

test('os aprendizados no prompt têm limite: ficam os mais recentes', () => {
  const { projeto } = repositorio();
  const c = caminhos(projeto, 'longo');
  for (let i = 1; i <= 200; i++) registrarAprendizado(c, { etapa: 1, origem: 'aplicar', texto: `aprendizado número ${i} ${'x'.repeat(40)}` });
  const texto = aprendizadosParaPrompt(c, 2000);
  assert.ok(texto.length <= 2200);
  assert.match(texto, /aprendizado número 200 /);
  assert.doesNotMatch(texto, /aprendizado número 1 /);
  assert.match(texto, /mais antigo\(s\) omitido\(s\)/);
});

test('gerar skills e consolidar os aprendizados em skills', async () => {
  const { projeto, log } = repositorio();
  fs.writeFileSync(path.join(projeto.raiz, 'AGENTS.md'), '# Instruções\n');
  const gerado = await gerarSkills(projeto);
  assert.deepEqual(gerado.criadas, ['.claude/skills/convencoes-do-projeto/SKILL.md'], 'com AGENTS.md, só as skills');
  assert.ok(gerado.skills.every((s) => !s.problemas.length));
  await assert.rejects(consolidarMemoria(projeto), /nenhum loop tem aprendizados/);

  const specs = fs.mkdtempSync(path.join(projeto.raiz, 'specs-'));
  fs.writeFileSync(path.join(specs, '01-a.md'), '# A\n\n- [ ] fazer a\n');
  criarDeSpecs(projeto, 'antigo', specs);
  registrarAprendizado(caminhos(projeto, 'antigo'), { etapa: 3, origem: 'aplicar', texto: 'as migrações rodam antes dos testes integrados' });
  assert.equal(aprendizadosDosLoops(projeto).length, 1);
  const consolidado = await consolidarMemoria(projeto);
  assert.deepEqual(consolidado.criadas, ['.claude/skills/aprendizados-dos-loops/SKILL.md']);
  assert.match(log('status', '--short'), /\?\? \.claude\//, 'as skills ficam sem commit, para uma pessoa revisar');
});

test('projeto sem contexto: o gerar escreve também o AGENTS.md', async () => {
  const { projeto, raiz } = repositorio();
  fs.rmSync(path.join(raiz, 'README.md'), { force: true });
  for (const a of ['AGENTS.md', 'CLAUDE.md']) fs.rmSync(path.join(raiz, a), { force: true });
  assert.equal(contextoDoProjeto(raiz).vazio, true);
  const gerado = await gerarSkills(projeto);
  assert.ok(gerado.criadas.includes('AGENTS.md'), gerado.criadas.join(', '));
  assert.ok(fs.existsSync(path.join(raiz, 'AGENTS.md')));
  const depois = contextoDoProjeto(raiz);
  assert.deepEqual(depois.instrucoes, ['AGENTS.md']);
  assert.equal(depois.vazio, false);
});

test('com o Copilot, as skills geradas vão para .github/skills e continuam visíveis', async () => {
  const { projeto, raiz } = repositorio();
  fs.writeFileSync(path.join(raiz, 'AGENTS.md'), '# Instruções\n');
  assert.equal(pastaDeSkillsDoAgente('copilot'), '.github/skills');
  assert.equal(pastaDeSkillsDoAgente('claude'), '.claude/skills');
  const gerado = await gerarSkills(projeto, { agente: 'copilot' });
  assert.deepEqual(gerado.criadas, ['.github/skills/convencoes-do-projeto/SKILL.md']);
  assert.match(skillsParaPrompt(raiz), /\.github\/skills\/convencoes-do-projeto\/SKILL\.md/);
});

test('o planejar orienta projetos sem documentação', () => {
  const texto = fs.readFileSync(new URL('../src/loops/prompts/planejar.md', import.meta.url), 'utf8');
  assert.match(texto, /copilot-instructions\.md/);
  assert.match(texto, /descubra pelo código/);
});

test('README curto mas útil conta; só o título não; vale README.* em qualquer caixa', () => {
  const { raiz } = repositorio();
  fs.rmSync(path.join(raiz, 'README.md'), { force: true });
  assert.equal(temReadmeComConteudo(raiz), false, 'sem README');
  fs.writeFileSync(path.join(raiz, 'README.md'), '# app\n\n');
  assert.equal(temReadmeComConteudo(raiz), false, 'só o título não conta');
  fs.rmSync(path.join(raiz, 'README.md'));
  fs.writeFileSync(path.join(raiz, 'readme.txt'), 'App\n===\n\nmvn package && java -jar app.jar\n');
  assert.equal(temReadmeComConteudo(raiz), true, 'readme.txt curto com o comando de build conta');
  assert.equal(contextoDoProjeto(raiz).readme, true);
});

test('com o Copilot, a sessão pode atualizar as skills que já estão em .claude/skills', () => {
  const { raiz } = repositorio();
  assert.equal(escritaPermitida(raiz, '.github/skills'), '`.github/skills`');
  escreverSkill(raiz, 'testes', '---\nname: testes\ndescription: Como escrever testes.\n---\n');
  assert.equal(escritaPermitida(raiz, '.github/skills'), '`.github/skills` e `.claude/skills`');
  assert.equal(escritaPermitida(raiz, '.github/skills', true), '`.github/skills`, `.claude/skills` e do `AGENTS.md`');
  assert.equal(escritaPermitida(raiz, '.claude/skills'), '`.claude/skills`', 'sem repetir a pasta');
  for (const p of ['skills', 'consolidar']) {
    const texto = fs.readFileSync(new URL(`../src/loops/prompts/${p}.md`, import.meta.url), 'utf8');
    assert.match(texto, /Não altere nada fora de \{\{PERMITIDO\}\}/, p);
    assert.match(texto, /no(\s+)lugar onde ela está/, p);
  }
});
