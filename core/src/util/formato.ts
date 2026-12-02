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

/** $ 14,87 (o Claude Code informa o custo em dólares) */
export function usd(valor: number | undefined): string {
  return `$ ${(valor ?? 0).toFixed(2).replace('.', ',')}`;
}

/** 12.345 tokens (o Codex e o Copilot informam tokens, não dólares) */
export function tokens(valor: number | undefined): string {
  return `${Math.round(valor ?? 0).toLocaleString('pt-BR')} tokens`;
}

/**
 * O gasto como o agente informa, sempre com um valor (é uma métrica): em
 * dólares quando há custo, em tokens quando há tokens; sem nenhum dos dois
 * ainda, zero na unidade do agente ($ no Claude, tokens no Codex e no Copilot).
 */
export function gasto(custo: number | undefined, tok?: number, agente?: string): string {
  const cot = fonte.cotacao();
  if (custo) return cot ? `${usd(custo)} · ≈ ${brl(custo * cot)}` : usd(custo);
  const id = agente ?? 'claude';
  if (!tok && id === 'claude') return cot ? `${usd(0)} · ≈ ${brl(0)}` : usd(0);
  return comEstimativa(tok ?? 0, fonte.preco(id), cot);
}

/** R$ 10,45 */
export function brl(valor: number | undefined): string {
  return `R$ ${(valor ?? 0).toFixed(2).replace('.', ',')}`;
}

/**
 * `12.345 tokens · ≈ R$ 0,20`: tokens × preço (dólares por 1 milhão de tokens) × cotação
 * (reais por dólar). Sem cotação, a estimativa fica em dólares; sem preço, só os tokens.
 */
export function comEstimativa(tok: number, preco: number | undefined, cotacao?: number): string {
  if (!preco) return tokens(tok);
  const dolares = (tok * preco) / 1_000_000;
  return `${tokens(tok)} · ≈ ${cotacao ? brl(dolares * cotacao) : usd(dolares)}`;
}

/** De onde vêm o preço do token de cada agente e a cotação do dólar (as preferências da máquina registram). */
let fonte: { preco: (agente: string) => number | undefined; cotacao: () => number | undefined } = { preco: () => undefined, cotacao: () => undefined };
export function usarPrecos(f: typeof fonte) {
  fonte = f;
}

/** Tokens de um conjunto de sessões (só as do passo, quando informado). */
export function tokensDas(sessoes: { passo: string; tokens?: number }[], passo?: string): number {
  return sessoes.filter((s) => !passo || s.passo === passo).reduce((t, s) => t + (s.tokens ?? 0), 0);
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
