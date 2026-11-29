/**
 * Abre o CLI ou o desktop, em Linux, macOS e Windows.
 *
 *   npm run cli                       projeto = a pasta de onde o npm foi chamado
 *   npm run desktop -- --raiz ../app  outro projeto
 *
 * Na primeira vez instala as dependências do aikit (npm install na pasta do
 * aikit) e, no desktop, compila a interface. Os demais argumentos vão para a
 * aplicação.
 */
import { spawn, spawnSync, type SpawnOptions } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const aikit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const windows = process.platform === 'win32';
const [alvo, ...resto] = process.argv.slice(2);

// --raiz <pasta> (ou --raiz=<pasta>); sem ele, a pasta onde o npm foi chamado
const base = process.env.INIT_CWD || process.cwd();
let raiz = base;
let raizPedida = false;
const argumentos: string[] = [];
for (let i = 0; i < resto.length; i++) {
  const a = resto[i];
  if (a === '--raiz' && resto[i + 1]) {
    raiz = resto[++i];
    raizPedida = true;
  } else if (a.startsWith('--raiz=')) {
    raiz = a.slice('--raiz='.length);
    raizPedida = true;
  } else argumentos.push(a);
}
raiz = path.resolve(base, raiz);
// chamado de dentro da pasta do aikit sem --raiz: o desktop abre na escolha de projeto
const naPastaDoAikit = path.resolve(raiz) === aikit || path.resolve(raiz).startsWith(aikit + path.sep);

function falhar(mensagem: string): never {
  process.stderr.write(`aikit: ${mensagem}\n`);
  process.exit(1);
}

/** Roda e repassa o terminal (stdin/stdout/stderr); sai com o código do filho. */
function rodar(comando: string, args: string[], opcoes: SpawnOptions = {}) {
  const filho = spawn(comando, args, { stdio: 'inherit', shell: windows, ...opcoes });
  // ctrl+c chega ao filho pelo terminal; o lançador só espera ele terminar
  for (const sinal of ['SIGINT', 'SIGTERM'] as const) process.on(sinal, () => {});
  filho.on('error', (erro) => falhar(`não consegui executar ${comando}: ${erro.message}`));
  filho.on('exit', (codigo, sinal) => process.exit(codigo ?? (sinal ? 1 : 0)));
}

/** Instala as dependências na primeira vez (o pacote de referência diz se já estão lá). */
function garantirDependencias(referencia: string) {
  if (fs.existsSync(path.join(aikit, 'node_modules', referencia))) return;
  process.stdout.write('Instalando as dependências do aikit (só na primeira vez)…\n');
  const r = spawnSync('npm', ['install', '--no-audit', '--no-fund'], { cwd: aikit, stdio: 'inherit', shell: windows });
  if (r.status !== 0) falhar(`npm install falhou em ${aikit}`);
}

const [maior, menor] = process.versions.node.split('.').map(Number);
if (maior < 22 || (maior === 22 && menor < 18)) falhar(`o aikit precisa do Node 22.18 ou mais novo (atual: ${process.version})`);
if (!fs.existsSync(raiz)) falhar(`a pasta do projeto não existe: ${raiz}`);

// AIKIT_NODE: o desktop (Electron) roda o vigia e o CLI com este mesmo Node
const ambiente: NodeJS.ProcessEnv = { ...process.env, AIKIT_RAIZ: raiz, AIKIT_HOME: aikit, AIKIT_NODE: process.env.AIKIT_NODE ?? process.execPath };

if (alvo === 'cli') {
  garantirDependencias('ink');
  // node direto (sem shell): o Ink recebe o terminal intacto em qualquer sistema
  rodar(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(aikit, 'cli', 'bin', 'aikit.ts'), ...argumentos], {
    cwd: raiz,
    shell: false,
    env: ambiente,
  });
} else if (alvo === 'desktop') {
  garantirDependencias('electron');
  const desktop = path.join(aikit, 'desktop');
  if (!fs.existsSync(path.join(desktop, 'dist', 'main.js')) || argumentos.includes('--compilar')) {
    process.stdout.write('Compilando o desktop…\n');
    const r = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(desktop, 'scripts', 'build.ts')], {
      cwd: desktop,
      stdio: 'inherit',
    });
    if (r.status !== 0) falhar('a compilação do desktop falhou');
  }
  const electron = path.join(aikit, 'node_modules', '.bin', windows ? 'electron.cmd' : 'electron');
  const comRaiz = raizPedida || !naPastaDoAikit;
  if (!comRaiz) delete ambiente.AIKIT_RAIZ;
  rodar(electron, [desktop, ...(comRaiz ? ['--raiz', raiz] : []), ...argumentos.filter((a) => a !== '--compilar')], { cwd: raiz, env: ambiente });
} else {
  falhar('use "npm run cli" ou "npm run desktop"');
}
