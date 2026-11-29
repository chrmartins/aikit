import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface Resultado {
  codigo: number | null;
  duracaoMs: number;
  estourou: boolean;
  cancelado: boolean;
  /** As últimas linhas da saída (stdout + stderr). */
  cauda: string[];
}

export interface Opcoes {
  cwd: string;
  timeoutMs?: number;
  /** Arquivo que recebe a saída completa. */
  arquivo?: string;
  aoLer?: (linha: string, fluxo: 'out' | 'err') => void;
  env?: NodeJS.ProcessEnv;
  sinal?: AbortSignal;
  /** Encerra se não chegar nenhuma linha por este tempo. */
  ociosoMs?: number;
}

export const MAX_CAUDA = 200;

/**
 * O ambiente dos comandos que o aikit roda. Sem o NODE_TEST_CONTEXT: quando o
 * aikit roda dentro do `node --test`, essa variável faria o `node --test` do
 * projeto entrar em "modo filho" e terminar sempre com sucesso.
 */
export function ambienteDosFilhos(extra?: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = { ...process.env, ...extra };
  delete env.NODE_TEST_CONTEXT;
  return env;
}
const vivos = new Set<ChildProcess>();

/** Espera `ms`, ou menos se o sinal for abortado. */
export const esperar = (ms: number, sinal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    if (sinal?.aborted) return resolve();
    const timer = setTimeout(resolve, ms);
    sinal?.addEventListener('abort', () => {
      clearTimeout(timer);
      resolve();
    });
  });

function matar(filho: ChildProcess, sinal: NodeJS.Signals = 'SIGTERM') {
  if (!filho.pid) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(filho.pid), '/t', '/f']);
    else process.kill(-filho.pid, sinal);
  } catch {
    try {
      filho.kill(sinal);
    } catch {
      // já saiu
    }
  }
}

/** Encerra todos os filhos vivos (e os grupos deles). */
export function matarFilhos() {
  for (const filho of vivos) matar(filho);
}

/**
 * Roda um comando sem shell, linha a linha, com limite de tempo, sem herdar o
 * terminal. Cada filho fica no próprio grupo de processos para poder ser
 * encerrado junto com o que ele abriu.
 */
export function executar(comando: string, args: string[], opcoes: Opcoes): Promise<Resultado> {
  return new Promise((resolve) => {
    const inicio = Date.now();
    const cauda: string[] = [];
    let estourou = false;
    let cancelado = false;
    let saida: fs.WriteStream | undefined;
    if (opcoes.arquivo) {
      fs.mkdirSync(path.dirname(opcoes.arquivo), { recursive: true });
      saida = fs.createWriteStream(opcoes.arquivo);
    }
    let filho: ChildProcess;
    try {
      filho = spawn(comando, args, {
        cwd: opcoes.cwd,
        env: ambienteDosFilhos(opcoes.env),
        stdio: ['ignore', 'pipe', 'pipe'],
        detached: process.platform !== 'win32',
      });
    } catch (erro) {
      resolve({ codigo: 127, duracaoMs: 0, estourou: false, cancelado: false, cauda: [String(erro)] });
      return;
    }
    vivos.add(filho);
    let ultimoSinal = Date.now();
    const timers: NodeJS.Timeout[] = [];
    if (opcoes.timeoutMs)
      timers.push(
        setTimeout(() => {
          estourou = true;
          matar(filho);
        }, opcoes.timeoutMs),
      );
    if (opcoes.ociosoMs) {
      const ocioso = opcoes.ociosoMs;
      timers.push(
        setInterval(
          () => {
            if (Date.now() - ultimoSinal < ocioso) return;
            estourou = true;
            matar(filho);
          },
          Math.min(30_000, Math.max(50, ocioso / 4)),
        ),
      );
    }
    const abortar = () => {
      cancelado = true;
      matar(filho);
    };
    if (opcoes.sinal?.aborted) abortar();
    opcoes.sinal?.addEventListener('abort', abortar);

    const leitor = (fluxo: 'out' | 'err') => {
      let resto = '';
      return (pedaco: Buffer) => {
        ultimoSinal = Date.now();
        saida?.write(pedaco);
        const linhas = (resto + pedaco.toString('utf8')).split('\n');
        resto = linhas.pop() ?? '';
        for (const linha of linhas) emitir(linha.replace(/\r$/, ''), fluxo);
      };
    };
    const emitir = (linha: string, fluxo: 'out' | 'err') => {
      cauda.push(linha);
      if (cauda.length > MAX_CAUDA) cauda.shift();
      opcoes.aoLer?.(linha, fluxo);
    };
    filho.stdout?.on('data', leitor('out'));
    filho.stderr?.on('data', leitor('err'));
    const terminar = (codigo: number | null) => {
      vivos.delete(filho);
      timers.forEach((t) => clearTimeout(t));
      opcoes.sinal?.removeEventListener('abort', abortar);
      saida?.end();
      resolve({ codigo, duracaoMs: Date.now() - inicio, estourou, cancelado, cauda });
    };
    filho.on('error', (erro) => {
      emitir(String(erro), 'err');
      terminar(127);
    });
    filho.on('close', (codigo) => terminar(codigo));
  });
}

/** Roda uma linha de comando no shell do sistema. */
export function executarNoShell(linha: string, opcoes: Opcoes): Promise<Resultado> {
  return process.platform === 'win32'
    ? executar('cmd', ['/d', '/s', '/c', linha], opcoes)
    : executar('/bin/sh', ['-c', linha], opcoes);
}

/** O processo com este pid existe? */
export function processoVivo(pid: number | undefined): boolean {
  if (!pid || !Number.isInteger(pid)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (erro) {
    return (erro as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** O executável está no PATH? */
export function noPath(comando: string): string | undefined {
  const pastas = (process.env.PATH ?? '').split(path.delimiter);
  const extensoes = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const pasta of pastas)
    for (const ext of extensoes) {
      const candidato = path.join(pasta, comando + ext);
      try {
        fs.accessSync(candidato, fs.constants.X_OK);
        if (fs.statSync(candidato).isFile()) return candidato;
      } catch {
        // segue procurando
      }
    }
  return undefined;
}
