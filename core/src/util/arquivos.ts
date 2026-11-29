import fs from 'node:fs';
import path from 'node:path';

/** Lê um JSON; undefined se não existe ou está inválido. */
export function lerJson<T>(arquivo: string): T | undefined {
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8')) as T;
  } catch {
    return undefined;
  }
}

/** Grava de forma atômica: arquivo temporário + rename. */
export function gravarJson(arquivo: string, valor: unknown) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, `${JSON.stringify(valor, null, 2)}\n`);
  fs.renameSync(tmp, arquivo);
}

export function gravarTexto(arquivo: string, texto: string) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, texto);
  fs.renameSync(tmp, arquivo);
}

export function anexarLinha(arquivo: string, linha: string) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.appendFileSync(arquivo, `${linha}\n`);
}

export function lerTexto(arquivo: string): string | undefined {
  try {
    return fs.readFileSync(arquivo, 'utf8');
  } catch {
    return undefined;
  }
}

/** Lê as linhas JSON de um arquivo .jsonl (as inválidas são ignoradas). */
export function lerJsonl<T>(arquivo: string, ultimas?: number): T[] {
  const texto = lerTexto(arquivo);
  if (!texto) return [];
  let linhas = texto.split('\n').filter(Boolean);
  if (ultimas !== undefined) linhas = linhas.slice(-ultimas);
  const saida: T[] = [];
  for (const linha of linhas) {
    try {
      saida.push(JSON.parse(linha) as T);
    } catch {
      // linha parcial (gravação em andamento)
    }
  }
  return saida;
}
