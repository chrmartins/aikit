/** Converte texto com cores ANSI (SGR) em HTML, para capturas das telas. */
const BASICAS = ['#0d1117', '#ff6b6b', '#3fb950', '#e3b341', '#58a6ff', '#d670d6', '#39c5cf', '#c9d1d9'];
const BRILHANTES = ['#6e7681', '#ff8585', '#56d364', '#f0c94b', '#79c0ff', '#e08ae0', '#56d4dd', '#ffffff'];
const cor256 = (n: number): string => {
  if (n < 8) return BASICAS[n];
  if (n < 16) return BRILHANTES[n - 8];
  if (n >= 232) { const v = 8 + (n - 232) * 10; return `rgb(${v},${v},${v})`; }
  const i = n - 16; const c = (x: number) => (x ? 55 + x * 40 : 0);
  return `rgb(${c(Math.floor(i / 36))},${c(Math.floor(i / 6) % 6)},${c(i % 6)})`;
};
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

interface Estilo { fg?: string; bg?: string; b?: boolean; d?: boolean; i?: boolean; u?: boolean; s?: boolean; inv?: boolean }

export function ansiParaHtml(texto: string): string {
  let st: Estilo = {};
  let html = '';
  let aberto = false;
  const abrir = () => {
    const css: string[] = [];
    let fg = st.fg, bg = st.bg;
    if (st.inv) [fg, bg] = [bg ?? '#0d1117', fg ?? '#c9d1d9'];
    if (fg) css.push(`color:${fg}`);
    if (bg) css.push(`background:${bg}`);
    if (st.b) css.push('font-weight:700');
    if (st.d) css.push('opacity:.6');
    if (st.i) css.push('font-style:italic');
    const deco = [st.u && 'underline', st.s && 'line-through'].filter(Boolean).join(' ');
    if (deco) css.push(`text-decoration:${deco}`);
    if (aberto) html += '</span>';
    html += `<span style="${css.join(';')}">`;
    aberto = true;
  };
  const partes = texto.split(/(\x1b\[[0-9;]*m)/);
  for (const p of partes) {
    const m = /^\x1b\[([0-9;]*)m$/.exec(p);
    if (!m) { html += esc(p); continue; }
    const c = m[1] === '' ? [0] : m[1].split(';').map(Number);
    for (let i = 0; i < c.length; i++) {
      const n = c[i];
      if (n === 0) st = {};
      else if (n === 1) st.b = true; else if (n === 2) st.d = true; else if (n === 3) st.i = true;
      else if (n === 4) st.u = true; else if (n === 7) st.inv = true; else if (n === 9) st.s = true;
      else if (n === 22) { st.b = false; st.d = false; } else if (n === 23) st.i = false; else if (n === 24) st.u = false;
      else if (n === 27) st.inv = false; else if (n === 29) st.s = false;
      else if (n >= 30 && n <= 37) st.fg = BASICAS[n - 30]; else if (n >= 90 && n <= 97) st.fg = BRILHANTES[n - 90];
      else if (n === 39) st.fg = undefined;
      else if (n >= 40 && n <= 47) st.bg = BASICAS[n - 40]; else if (n >= 100 && n <= 107) st.bg = BRILHANTES[n - 100];
      else if (n === 49) st.bg = undefined;
      else if ((n === 38 || n === 48) && c[i + 1] === 2) { const v = `rgb(${c[i + 2]},${c[i + 3]},${c[i + 4]})`; if (n === 38) st.fg = v; else st.bg = v; i += 4; }
      else if ((n === 38 || n === 48) && c[i + 1] === 5) { const v = cor256(c[i + 2]); if (n === 38) st.fg = v; else st.bg = v; i += 2; }
    }
    abrir();
  }
  if (aberto) html += '</span>';
  return html;
}

export function paginaHtml(telas: { id: string; titulo: string; ansi: string }[]): string {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>aikit CLI · telas</title>
<style>body{background:#010409;color:#c9d1d9;font-family:-apple-system,sans-serif;margin:24px}
h2{font-size:14px;color:#8b949e;font-weight:500;margin:28px 0 8px}
pre{background:#0d1117;border:1px solid #30363d;border-radius:10px;padding:16px 18px;display:inline-block;
font:13px/1.35 "JetBrains Mono","SF Mono",Menlo,monospace;margin:0;color:#c9d1d9}</style></head><body>
${telas.map((t) => `<h2 id="${t.id}">${esc(t.titulo)}</h2><pre>${ansiParaHtml(t.ansi)}</pre>`).join('\n')}
</body></html>`;
}
