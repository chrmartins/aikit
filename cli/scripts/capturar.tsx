/**
 * Monta um projeto de demonstração (com o Claude falso), roda um loop e a
 * esteira de testes de verdade e captura as telas em ANSI + HTML (capturas/, fora do git).
 *
 *   FORCE_COLOR=3 npx tsx scripts/capturar.tsx <pasta-temporaria>
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'ink';
import React from 'react';
import { CONFIG_EXEMPLO, criarConfigExemplo } from '../../core/src/config.js';
import { executarEsteira, novoRegistro } from '../../core/src/esteira/execucao.js';
import { iniciar } from '../../core/src/loops/controle.js';
import { caminhos, gravarLoop, lerLoop } from '../../core/src/loops/loops.js';
import { planejarLoop } from '../../core/src/loops/planejador.js';
import { abrirProjeto } from '../../core/src/projeto.js';
import { App, type Tela } from '../src/ui/App.js';
import { dimensoesFixas } from '../src/ui/hooks.js';
import { esperar } from '../../core/src/util/processo.js';
import { paginaHtml } from './ansi-html.js';

void React;
const aqui = path.dirname(fileURLToPath(import.meta.url));
const destino = path.join(aqui, '..', 'capturas');
const raiz = path.resolve(process.argv[2] ?? fs.mkdtempSync('/tmp/aikit-demo-'));
process.env.AIKIT_CLAUDE = path.join(aqui, '..', '..', 'core', 'scripts', 'agente-falso.ts');
process.env.AIKIT_FALSO_ATRASO = '120';
process.env.AIKIT_RAIZ = raiz;

fs.rmSync(raiz, { recursive: true, force: true });
fs.mkdirSync(raiz, { recursive: true });
const git = (...args: string[]) => execFileSync('git', args, { cwd: raiz, stdio: 'pipe' }).toString();
git('init', '-q', '-b', 'main');
git('config', 'user.name', 'Ana Souza');
git('config', 'user.email', 'ana@exemplo.dev');
fs.writeFileSync(path.join(raiz, 'README.md'), '# financas-app\n');
git('add', '.');
git('commit', '-qm', 'chore: início do projeto');
const projeto = abrirProjeto(raiz);
criarConfigExemplo(projeto);
git('add', '.');
git('commit', '-qm', 'chore: configuração do aikit');
git('checkout', '-q', '-b', 'feat/lancamentos');

const telas: { id: string; titulo: string; ansi: string }[] = [];
function capturar(id: string, titulo: string, inicial: Tela[], cols = 100, rows = 36) {
  dimensoesFixas.cols = cols;
  dimensoesFixas.rows = rows;
  const ansi = renderToString(<App projeto={projeto} inicial={inicial} />, { columns: cols });
  telas.push({ id, titulo, ansi });
  fs.mkdirSync(destino, { recursive: true });
  fs.writeFileSync(path.join(destino, `${id}.ans`), ansi);
}

// ─── loop: planejamento + execução até o meio da fase 2 ──────────────────────
await planejarLoop(projeto, 'financas-app', 'Um app de finanças pessoais (plano grande)');
const loop = lerLoop(projeto, 'financas-app')!;
loop.status = 'pendente';
loop.config.verificacoes = [
  { id: 'tipos', rotulo: 'Tipos', comando: 'node -e "setTimeout(()=>{},300)"', pasta: '.' },
  { id: 'testes', rotulo: 'Testes', comando: 'test -f aikit-demo/recuperado.txt || (echo "Error: 2 testes falhando em findByPeriodo" && exit 1)', pasta: '.' },
];
loop.config.limites = { correcoes: 1 };
gravarLoop(projeto, loop);
capturar('01-menu-100', 'Menu · 100 colunas', [{ tipo: 'menu' }], 100, 40);
capturar('01b-menu-160', 'Menu · tela cheia 160×42', [{ tipo: 'menu' }], 160, 42);

await iniciar(projeto, 'financas-app');
const c = caminhos(projeto, 'financas-app');
for (let i = 0; i < 600; i++) {
  const l = lerLoop(projeto, 'financas-app');
  if (l?.iteracao?.etapa === 6 && l.iteracao.passoAtual === 3) break;
  await esperar(100);
}
await esperar(700);
capturar('02-painel-100', 'Painel do loop · executando · 100 colunas', [{ tipo: 'loop', nome: 'financas-app' }], 100, 32);
capturar('02b-painel-160', 'Painel do loop · tela cheia 160×42', [{ tipo: 'loop', nome: 'financas-app' }], 160, 42);
capturar('03-painel-80', 'Painel do loop · 80 colunas', [{ tipo: 'loop', nome: 'financas-app' }], 80, 30);
capturar('04-menu-loops', 'Menu com o resumo vivo dos loops · 80 colunas', [{ tipo: 'menu' }], 80, 30);
capturar('05-lista-loops', 'Lista de loops', [{ tipo: 'loops' }], 100, 24);
capturar('06-logs-passo', 'Detalhe do passo e logs (Verificar ponto de partida da etapa 1, recuperado)', [{ tipo: 'logs', nome: 'financas-app', etapa: 1, passo: 'partida' }], 100, 40);
capturar('07-logs-etapa', 'Logs da etapa em andamento', [{ tipo: 'logs', nome: 'financas-app', etapa: 6 }], 100, 34);

// pausa e espera o vigia parar
fs.writeFileSync(c.controle, JSON.stringify({ pausar: true, parar: false }));
for (let i = 0; i < 300 && lerLoop(projeto, 'financas-app')?.status === 'executando'; i++) await esperar(100);
const pausado = lerLoop(projeto, 'financas-app')!;
capturar('08-painel-pausado', 'Painel · pausado', [{ tipo: 'loop', nome: 'financas-app' }], 100, 30);
pausado.status = 'aguardando';
pausado.ultimaExecucao = {
  ...pausado.ultimaExecucao!,
  desfecho: 'aguardando',
  motivo: 'o Claude Code não está autenticado',
  oQueFazer: 'rode `claude` e faça /login; depois continue o loop',
};
gravarLoop(projeto, pausado);
capturar('09-painel-aguardando-80', 'Painel · aguardando você · 80 colunas', [{ tipo: 'loop', nome: 'financas-app' }], 80, 30);

// ─── esteira de testes ───────────────────────────────────────────────────────
capturar('10-testes-escolha', 'Testes · escolher os tipos', [{ tipo: 'testes' }], 100, 30);
const andamento = novoRegistro(projeto, CONFIG_EXEMPLO);
const promessa = executarEsteira(projeto, CONFIG_EXEMPLO, {}, andamento);
await esperar(1600);
capturar('11-testes-andamento', 'Testes · esteira em andamento', [{ tipo: 'testes', registro: andamento }], 100, 36);
capturar('11b-testes-160', 'Testes · tela cheia 160×42', [{ tipo: 'testes', registro: andamento }], 160, 42);
await promessa;
capturar('12-testes-avisos', 'Testes · passou com avisos', [{ tipo: 'testes', registro: andamento }], 100, 36);
const falhando = structuredClone(CONFIG_EXEMPLO);
falhando.esteira!.estagios[1].suites[0].comando = 'echo "FAIL api/login.spec.ts > recusa senha errada"; echo "Tests: 1 failed, 7 passed"; exit 1';
const falha = await executarEsteira(projeto, falhando);
capturar('13-testes-falha', 'Testes · falha nos funcionais', [{ tipo: 'testes', registro: falha }], 100, 36);
capturar('14-testes-historico', 'Testes · histórico', [{ tipo: 'historicoDeTestes' }], 100, 16);
capturar('16-submenu', 'Submenu · Dados › migrações', [{ tipo: 'menu', submenu: 'migracoes' }], 100, 30);
capturar('17-status', 'Status', [{ tipo: 'status' }], 100, 20);

fs.writeFileSync(path.join(destino, 'index.html'), paginaHtml(telas));
process.stdout.write(`${telas.length} telas em ${destino}\nprojeto de demonstração: ${raiz}\n`);
process.exit(0);
