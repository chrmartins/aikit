import os from 'node:os';

const dois = (n: number) => String(n).padStart(2, '0');

/** 3h42m21s · 12m51s · 0m04s */
export function duracao(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '–';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const seg = s % 60;
  return h ? `${h}h${dois(m)}m${dois(seg)}s` : `${m}m${dois(seg)}s`;
}

/** 2s · 51s · 1m15s · 1h02m03s */
export function duracaoCurta(ms: number | undefined): string {
  if (ms === undefined || !Number.isFinite(ms) || ms < 0) return '–';
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  return duracao(ms).replace(/^0m/, '');
}

/** Cronômetro curto: 01:12:04 ou 12:04. */
export function cronometro(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  return h ? `${dois(h)}:${dois(Math.floor((s % 3600) / 60))}:${dois(s % 60)}` : `${dois(Math.floor(s / 60))}:${dois(s % 60)}`;
}

/** US$ 14,87 */
export function usd(valor: number | undefined): string {
  if (!valor) return '–';
  return `US$ ${valor.toFixed(2).replace('.', ',')}`;
}

/** 14:32:07 */
export function hora(em: number | string | undefined): string {
  if (em === undefined) return '--:--:--';
  const d = new Date(em);
  return `${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
}

/** "há 2s", "há 3 min", "há 2 h", "há 4 dias" */
export function ha(em: number | string | undefined, agora = Date.now()): string {
  if (em === undefined) return '–';
  const s = Math.max(0, Math.floor((agora - new Date(em).getTime()) / 1000));
  if (s < 60) return `há ${s}s`;
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return `há ${Math.floor(s / 86400)} dia${s >= 172800 ? 's' : ''}`;
}

/** HHmmss para nomes de arquivo. */
export function carimbo(d = new Date()): string {
  return `${dois(d.getHours())}${dois(d.getMinutes())}${dois(d.getSeconds())}`;
}

/** AAAAMMDD-HHmmss */
export function carimboLongo(d = new Date()): string {
  return `${d.getFullYear()}${dois(d.getMonth() + 1)}${dois(d.getDate())}-${carimbo(d)}`;
}

/** Uma linha só, cortada em `max` caracteres. */
export function umaLinha(texto: string, max = 200): string {
  const linha = texto.replace(/\s+/g, ' ').trim();
  return linha.length > max ? `${linha.slice(0, max - 1)}…` : linha;
}

export function cortar(texto: string, max: number): string {
  if (max <= 0) return '';
  return texto.length > max ? `${texto.slice(0, Math.max(0, max - 1))}…` : texto;
}

/** Caminho com ~ no lugar da home. */
export function til(caminho: string): string {
  const home = os.homedir();
  return caminho.startsWith(home) ? `~${caminho.slice(home.length)}` : caminho;
}

export const mensagemDeErro = (erro: unknown) => (erro instanceof Error ? erro.message : String(erro));

/** kebab-case sem acentos. */
export function kebab(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
