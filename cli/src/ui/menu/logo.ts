/** "AIKIT" em ANSI Shadow. */
export const LOGO = [
  ' █████╗ ██╗██╗  ██╗██╗████████╗',
  '██╔══██╗██║██║ ██╔╝██║╚══██╔══╝',
  '███████║██║█████╔╝ ██║   ██║   ',
  '██╔══██║██║██╔═██╗ ██║   ██║   ',
  '██║  ██║██║██║  ██╗██║   ██║   ',
  '╚═╝  ╚═╝╚═╝╚═╝  ╚═╝╚═╝   ╚═╝   ',
];

type Rgb = [number, number, number];
const hexParaRgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const rgbParaHex = (rgb: Rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

/** Cor da coluna `i` de `total` num degradê que passa por todas as paradas. */
export function corDoDegrade(i: number, total: number, paradas: string[]): string {
  if (paradas.length === 1 || total <= 1) return paradas[0];
  const pos = (i / (total - 1)) * (paradas.length - 1);
  const trecho = Math.min(Math.floor(pos), paradas.length - 2);
  const t = pos - trecho;
  const [a, b] = [hexParaRgb(paradas[trecho]), hexParaRgb(paradas[trecho + 1])];
  return rgbParaHex(a.map((v, k) => v + (b[k] - v) * t) as Rgb);
}

/** Fatia uma linha em trechos de `passo` colunas, cada um com a sua cor. */
export function fatiasDoDegrade(linha: string, paradas: string[], passo = 2): { texto: string; cor: string }[] {
  const chars = [...linha];
  const fatias: { texto: string; cor: string }[] = [];
  for (let i = 0; i < chars.length; i += passo) fatias.push({ texto: chars.slice(i, i + passo).join(''), cor: corDoDegrade(i, chars.length, paradas) });
  return fatias;
}
