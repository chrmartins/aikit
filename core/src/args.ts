export interface Argumentos {
  comando?: string;
  posicionais: string[];
  opcoes: Record<string, string | true>;
}

/** `aikit loops:new --nome=x --objetivo "texto" -y` */
export function lerArgumentos(argv: string[]): Argumentos {
  const r: Argumentos = { posicionais: [], opcoes: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [chave, valor] = a.slice(2).split(/=(.*)/s, 2);
      if (valor !== undefined) r.opcoes[chave] = valor;
      else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('-')) r.opcoes[chave] = argv[++i];
      else r.opcoes[chave] = true;
    } else if (/^-[a-z]$/.test(a)) {
      r.opcoes[{ y: 'yes', h: 'help', v: 'version' }[a[1]] ?? a[1]] = true;
    } else if (!r.comando) r.comando = a;
    else r.posicionais.push(a);
  }
  return r;
}

export const texto = (v: string | true | undefined) => (typeof v === 'string' ? v : undefined);
