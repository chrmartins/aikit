import type { IdAgente } from '../../../core/src/agentes/agentes.js';
import type { InfoDosAgentes } from '../../src/api.ts';

export interface Escolha {
  agente: IdAgente;
  /** Vazio = o modelo padrão do agente. */
  modelo: string;
}

/** A escolha inicial: o agente preferido desta máquina e o modelo dele. */
export const escolhaPadrao = (info: InfoDosAgentes): Escolha => ({ agente: info.padrao, modelo: info.modelos[info.padrao] ?? '' });

/**
 * Agente (só os instalados podem ser escolhidos) e modelo: um campo livre com
 * os modelos sugeridos do agente, porque cada conta tem os seus.
 */
export function SeletorDeAgente({
  info,
  valor,
  aoMudar,
  desativado,
}: {
  info: InfoDosAgentes;
  valor: Escolha;
  aoMudar: (e: Escolha) => void;
  desativado?: boolean;
}) {
  const atual = info.agentes.find((a) => a.id === valor.agente);
  const lista = `modelos-${valor.agente}`;
  return (
    <div className="seletor-agente">
      <label>
        <span>Agente de IA</span>
        <select
          value={valor.agente}
          disabled={desativado}
          onChange={(e) => {
            const agente = e.target.value as IdAgente;
            aoMudar({ agente, modelo: info.modelos[agente] ?? '' });
          }}
        >
          {info.agentes.map((a) => (
            <option key={a.id} value={a.id} disabled={!a.instalado}>
              {a.nome}
              {a.instalado ? (a.versao ? ` · ${a.versao}` : '') : ' · não instalado'}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>Modelo</span>
        <input
          className="mono"
          list={lista}
          value={valor.modelo}
          disabled={desativado}
          placeholder="padrão do agente"
          onChange={(e) => aoMudar({ ...valor, modelo: e.target.value.trim() })}
        />
        <datalist id={lista}>
          {atual?.modelos.map((m) => (
            <option key={m.id} value={m.id}>
              {m.descricao}
            </option>
          ))}
        </datalist>
      </label>
      {atual && !atual.informaCusto && <small className="sutil">O {atual.nome} não informa o custo em US$: o aikit mostra os tokens.</small>}
      {atual && !atual.instalado && <small className="tom-texto-ambar">Instale com: {atual.instalar}</small>}
    </div>
  );
}
