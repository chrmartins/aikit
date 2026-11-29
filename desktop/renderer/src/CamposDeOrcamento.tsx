import type { IdAgente } from '../../../core/src/agentes/agentes.js';
import type { Orcamento } from '../../../core/src/loops/tipos.js';

/** Os valores digitados (texto, para aceitar vírgula e campo vazio). */
export type TextoDoOrcamento = Record<keyof Orcamento, string>;

export const textoVazio = (o?: Orcamento): TextoDoOrcamento => ({
  custo: o?.custo ? String(o.custo).replace('.', ',') : '',
  horas: o?.horas ? String(o.horas).replace('.', ',') : '',
  tokens: o?.tokens ? String(o.tokens) : '',
  premium: o?.premium ? String(o.premium) : '',
});

/** Texto → limites: número define, vazio ou 0 remove. Devolve o erro, se houver valor inválido. */
export function lerOrcamento(t: TextoDoOrcamento): { valor?: Partial<Record<keyof Orcamento, number | null>>; erro?: string } {
  const valor: Partial<Record<keyof Orcamento, number | null>> = {};
  for (const k of Object.keys(t) as (keyof Orcamento)[]) {
    const bruto = t[k].trim();
    if (!bruto) {
      valor[k] = null;
      continue;
    }
    const n = Number(bruto.replace(/\./g, k === 'tokens' ? '' : '.').replace(',', '.'));
    if (!Number.isFinite(n) || n < 0) return { erro: `valor inválido em ${k}: ${bruto}` };
    valor[k] = n > 0 ? n : null;
  }
  return { valor };
}

const CAMPOS: { chave: keyof Orcamento; rotulo: string; dica: string; mede: IdAgente[] }[] = [
  { chave: 'custo', rotulo: 'Custo (US$)', dica: 'ex.: 30', mede: ['claude'] },
  { chave: 'horas', rotulo: 'Tempo (horas)', dica: 'ex.: 4', mede: ['claude', 'codex', 'copilot'] },
  { chave: 'tokens', rotulo: 'Tokens', dica: 'ex.: 2000000', mede: ['codex', 'copilot'] },
  { chave: 'premium', rotulo: 'Requisições premium', dica: 'ex.: 300', mede: ['copilot'] },
];

/**
 * Os limites do orçamento. Só aparecem os que o agente informa: o Claude Code
 * informa custo, o Codex tokens, o Copilot tokens e requisições premium; o
 * tempo vale para todos.
 */
export function CamposDeOrcamento({
  agente,
  valor,
  aoMudar,
  desativado,
}: {
  agente: IdAgente;
  valor: TextoDoOrcamento;
  aoMudar: (v: TextoDoOrcamento) => void;
  desativado?: boolean;
}) {
  const campos = CAMPOS.filter((c) => c.mede.includes(agente) || valor[c.chave]);
  return (
    <div className="campos-orcamento">
      {campos.map((c) => (
        <label key={c.chave}>
          <span>{c.rotulo}</span>
          <input
            className="mono"
            inputMode="decimal"
            placeholder={`sem limite · ${c.dica}`}
            value={valor[c.chave]}
            disabled={desativado}
            onChange={(e) => aoMudar({ ...valor, [c.chave]: e.target.value })}
          />
          {!c.mede.includes(agente) && <small className="tom-texto-ambar">este agente não informa esse valor</small>}
        </label>
      ))}
    </div>
  );
}
