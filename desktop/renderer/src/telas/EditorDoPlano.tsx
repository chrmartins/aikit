import { useState } from 'react';
import type { OperacaoDoPlano } from '../../../../core/src/loops/edicao.js';
import type { Loop } from '../../../../core/src/loops/tipos.js';
import type { EstadoDoLoop } from '../../../src/api.ts';
import { api, classes, ha } from '../apoio.ts';
import { Botao, Icone } from '../componentes.tsx';

type Formulario = { titulo: string; descricao: string };

/**
 * O plano em modo de edição: etapas pendentes podem ser incluídas, editadas,
 * movidas e removidas; fases podem ser incluídas, renomeadas e removidas.
 * Entregues e a etapa em andamento aparecem travadas, com o motivo.
 */
export function EditorDoPlano({ estado, aoConcluir }: { estado: EstadoDoLoop; aoConcluir: () => void }) {
  const { loop, travas } = estado;
  const [erro, setErro] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [editando, setEditando] = useState<{ etapa: number } & Formulario>();
  const [incluindo, setIncluindo] = useState<{ fase: number } & Formulario>();
  const [renomeando, setRenomeando] = useState<{ fase: number; nome: string }>();
  const [novaFase, setNovaFase] = useState<string>();

  const aplicar = async (operacao: OperacaoDoPlano) => {
    setOcupado(true);
    setErro(undefined);
    const r = await api().editarPlano(loop.nome, operacao);
    setOcupado(false);
    if (!r.ok) {
      setErro(r.erro);
      return false;
    }
    setAviso(r.valor);
    return true;
  };

  /** Sobe ou desce uma etapa; na ponta da fase, passa para a fase vizinha. */
  const mover = (fase: number, indice: number, direcao: -1 | 1) => {
    const etapas = loop.fases[fase].etapas;
    const etapa = etapas[indice];
    if (direcao === -1 && indice > 0) return aplicar({ tipo: 'moverEtapa', etapa: etapa.numero, fase, posicao: indice - 1 });
    if (direcao === 1 && indice < etapas.length - 1) return aplicar({ tipo: 'moverEtapa', etapa: etapa.numero, fase, posicao: indice + 1 });
    if (direcao === -1 && fase > 0) return aplicar({ tipo: 'moverEtapa', etapa: etapa.numero, fase: fase - 1 });
    if (direcao === 1 && fase < loop.fases.length - 1) return aplicar({ tipo: 'moverEtapa', etapa: etapa.numero, fase: fase + 1, posicao: 0 });
  };

  return (
    <div className="pilha-pequena editor-do-plano">
      <div className="linha-entre">
        <div className="linha">
          <h2>Editando o plano</h2>
          <span className="sutil">só as etapas pendentes mudam; as entregues e a em andamento ficam travadas</span>
        </div>
        <Botao tipo="primario" icone="check" onClick={aoConcluir}>
          Concluir edição
        </Botao>
      </div>
      {erro && (
        <div className="faixa faixa-vermelho">
          <Icone nome="x" />
          <div>
            <strong>Não deu para mudar o plano</strong>
            <span>{erro}</span>
          </div>
        </div>
      )}
      {aviso && !erro && <small className="tom-texto-verde">✓ {aviso}</small>}

      <div className="grafo" style={{ gridTemplateColumns: `repeat(${loop.fases.length + 1}, minmax(240px, 1fr))` }}>
        {loop.fases.map((f, fi) => {
          const temTravada = f.etapas.some((e) => travas[e.numero]);
          return (
            <div key={`${fi}-${f.nome}`} className="fase">
              <div className="linha-entre mono pequeno">
                <span className="sutil">FASE {fi + 1}</span>
                <span className="linha">
                  <button type="button" className="link pequeno" onClick={() => setRenomeando({ fase: fi, nome: f.nome })}>
                    renomear
                  </button>
                  {!temTravada && (
                    <button
                      type="button"
                      className="link pequeno tom-texto-vermelho"
                      disabled={ocupado}
                      onClick={() => window.confirm(`Remover a fase "${f.nome}" e as ${f.etapas.length} etapa(s) dela?`) && aplicar({ tipo: 'removerFase', fase: fi })}
                    >
                      remover
                    </button>
                  )}
                </span>
              </div>
              {renomeando?.fase === fi ? (
                <form
                  className="linha"
                  onSubmit={async (ev) => {
                    ev.preventDefault();
                    if (await aplicar({ tipo: 'renomearFase', fase: fi, nome: renomeando.nome })) setRenomeando(undefined);
                  }}
                >
                  <input autoFocus value={renomeando.nome} onChange={(ev) => setRenomeando({ fase: fi, nome: ev.target.value })} />
                  <Botao tipo="primario" enviar desativado={ocupado}>
                    OK
                  </Botao>
                </form>
              ) : (
                <h3>{f.nome}</h3>
              )}
              <ol className="nos editaveis">
                {f.etapas.map((e, ei) => {
                  const trava = travas[e.numero];
                  if (editando?.etapa === e.numero)
                    return (
                      <li key={e.numero}>
                        <FormularioDeEtapa
                          valor={editando}
                          ocupado={ocupado}
                          aviso={e.specPronta ? 'spec pronta: a proposta escrita por você não muda' : undefined}
                          aoMudar={(v) => setEditando({ etapa: e.numero, ...v })}
                          aoCancelar={() => setEditando(undefined)}
                          aoSalvar={async () => {
                            if (await aplicar({ tipo: 'editarEtapa', etapa: e.numero, titulo: editando.titulo, descricao: editando.descricao })) setEditando(undefined);
                          }}
                        />
                      </li>
                    );
                  return (
                    <li key={e.numero} className={classes('no-editavel', trava && 'travado')} title={trava}>
                      <span className="sutil mono">{e.numero}</span>
                      <span className="cortado">{e.titulo}</span>
                      {trava ? (
                        <Icone nome={e.status === 'entregue' ? 'check' : 'play'} tamanho={13} className="sutil" />
                      ) : (
                        <span className="controles">
                          <button type="button" title="subir" disabled={ocupado} onClick={() => mover(fi, ei, -1)}>
                            ↑
                          </button>
                          <button type="button" title="descer" disabled={ocupado} onClick={() => mover(fi, ei, 1)}>
                            ↓
                          </button>
                          <button type="button" title="editar" disabled={ocupado} onClick={() => setEditando({ etapa: e.numero, titulo: e.titulo, descricao: e.descricao })}>
                            ✎
                          </button>
                          <button
                            type="button"
                            title="remover"
                            className="tom-texto-vermelho"
                            disabled={ocupado}
                            onClick={() => window.confirm(`Remover a etapa ${e.numero} ("${e.titulo}")?`) && aplicar({ tipo: 'removerEtapa', etapa: e.numero })}
                          >
                            ✕
                          </button>
                        </span>
                      )}
                    </li>
                  );
                })}
              </ol>
              {incluindo?.fase === fi ? (
                <FormularioDeEtapa
                  valor={incluindo}
                  ocupado={ocupado}
                  aoMudar={(v) => setIncluindo({ fase: fi, ...v })}
                  aoCancelar={() => setIncluindo(undefined)}
                  aoSalvar={async () => {
                    if (await aplicar({ tipo: 'adicionarEtapa', fase: fi, titulo: incluindo.titulo, descricao: incluindo.descricao })) setIncluindo(undefined);
                  }}
                />
              ) : (
                <button type="button" className="incluir" onClick={() => setIncluindo({ fase: fi, titulo: '', descricao: '' })}>
                  + etapa
                </button>
              )}
            </div>
          );
        })}
        <div className="fase fase-nova">
          {novaFase === undefined ? (
            <button type="button" className="incluir" onClick={() => setNovaFase('')}>
              + fase
            </button>
          ) : (
            <form
              className="pilha-pequena"
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (await aplicar({ tipo: 'adicionarFase', nome: novaFase })) setNovaFase(undefined);
              }}
            >
              <input autoFocus placeholder="nome da fase" value={novaFase} onChange={(ev) => setNovaFase(ev.target.value)} />
              <div className="linha">
                <Botao onClick={() => setNovaFase(undefined)}>Cancelar</Botao>
                <Botao tipo="primario" enviar desativado={ocupado || !novaFase.trim()}>
                  Incluir fase
                </Botao>
              </div>
            </form>
          )}
        </div>
      </div>
      <Historico loop={loop} />
    </div>
  );
}

function FormularioDeEtapa({
  valor,
  ocupado,
  aviso,
  aoMudar,
  aoCancelar,
  aoSalvar,
}: {
  valor: Formulario;
  ocupado: boolean;
  aviso?: string;
  aoMudar: (v: Formulario) => void;
  aoCancelar: () => void;
  aoSalvar: () => void;
}) {
  return (
    <form
      className="formulario-etapa"
      onSubmit={(ev) => {
        ev.preventDefault();
        aoSalvar();
      }}
    >
      <input autoFocus placeholder="título da etapa" value={valor.titulo} onChange={(ev) => aoMudar({ ...valor, titulo: ev.target.value })} />
      <textarea rows={3} placeholder="o que a etapa entrega, referências e limites" value={valor.descricao} onChange={(ev) => aoMudar({ ...valor, descricao: ev.target.value })} />
      {aviso && <small className="tom-texto-ambar">{aviso}</small>}
      <div className="linha">
        <Botao onClick={aoCancelar}>Cancelar</Botao>
        <Botao tipo="primario" enviar desativado={ocupado || !valor.titulo.trim()}>
          Salvar
        </Botao>
      </div>
    </form>
  );
}

function Historico({ loop }: { loop: Loop }) {
  const h = (loop.historicoDoPlano ?? []).slice(-6).reverse();
  if (!h.length) return null;
  return (
    <div className="historico-do-plano">
      <span className="sutil pequeno">Mudanças no plano</span>
      <ul>
        {h.map((x, i) => (
          <li key={i} className="pequeno">
            <span className="sutil">{ha(x.em)} · {x.quem} ·</span> {x.descricao}
          </li>
        ))}
      </ul>
    </div>
  );
}

