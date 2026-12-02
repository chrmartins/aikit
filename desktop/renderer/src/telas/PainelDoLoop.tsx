import { useState } from 'react';
import { nomeDoPasso, type Agora, type Etapa, type Loop, type StatusLoop } from '../../../../core/src/loops/tipos.js';
import type { AcaoDoLoop, EstadoDoLoop } from '../../../src/api.ts';
import type { Ir } from '../App.tsx';
import { api, classes, duracao, duracaoCurta, gasto, ha, hora, plural, tokensDas, usePolling, useTique } from '../apoio.ts';
import { Barra, Botao, Cartao, Icone, Marcador, PillDeStatus, TOM_DO_STATUS } from '../componentes.tsx';
import { EditorDoPlano } from './EditorDoPlano.tsx';
import { CamposDeOrcamento, lerOrcamento, textoVazio, type TextoDoOrcamento } from '../CamposDeOrcamento.tsx';
import { type Escolha, SeletorDeAgente } from '../SeletorDeAgente.tsx';

const todas = (loop: Loop) => loop.fases.flatMap((f) => f.etapas);

export function PainelDoLoop({ nome, ir, editar }: { nome: string; ir: Ir; editar?: boolean }) {
  const estado = usePolling(() => api().lerLoop(nome), 1000, [nome]);
  const [erro, setErro] = useState<string>();
  const [ocupado, setOcupado] = useState(false);
  const [editandoPlano, setEditandoPlano] = useState(!!editar);

  if (estado === undefined) return <div className="carregando">carregando…</div>;
  if (estado === null)
    return (
      <div className="pilha">
        <Trilha nome={nome} ir={ir} />
        <div className="faixa faixa-vermelho">
          <Icone nome="x" />
          <div>
            <strong>O loop "{nome}" não existe mais</strong>
            <span>Ele pode ter sido descartado por outra interface.</span>
          </div>
        </div>
      </div>
    );

  const executar = async (acao: AcaoDoLoop): Promise<void> => {
    if (acao === 'descartar' && !window.confirm(`Descartar o loop "${nome}"? A pasta .aikit/loops/${nome} será apagada.`)) return;
    if (acao === 'parar' && !window.confirm('Parar agora? O passo em andamento é interrompido e recomeça ao continuar.')) return;
    setOcupado(true);
    setErro(undefined);
    const r = await api().acao(nome, acao);
    setOcupado(false);
    if (!r.ok) setErro(r.erro);
    else if (acao === 'descartar') ir({ tela: 'loops' });
  };

  const { loop, status } = estado;
  return (
    <div className="pilha">
      <div className="linha-entre">
        <Trilha nome={nome} ir={ir} />
        <div className="abas">
          <button type="button" className="aba ativa">
            Visão geral
          </button>
          <button type="button" className="aba" onClick={() => ir({ tela: 'etapa', nome })}>
            Etapa e logs
          </button>
        </div>
      </div>
      <Cabecalho estado={estado} ocupado={ocupado} executar={executar} ir={ir} />
      {erro && (
        <div className="faixa faixa-vermelho">
          <Icone nome="x" />
          <div>
            <strong>Não deu certo</strong>
            <span>{erro}</span>
          </div>
        </div>
      )}
      {estado.loop.aprovacaoDeFase ? <RevisaoDaFase estado={estado} executar={executar} ocupado={ocupado} /> : <FaixaDeAlerta estado={estado} />}
      {editandoPlano && status !== 'executando' ? (
        <EditorDoPlano estado={estado} aoConcluir={() => setEditandoPlano(false)} />
      ) : (
        <Grafo loop={loop} status={status} agora={estado.agora} ir={ir} aoEditar={status !== 'executando' ? () => setEditandoPlano(true) : undefined} />
      )}
      <div className="duas-colunas">
        <EtapaAtual loop={loop} status={status} agora={estado.agora} ir={ir} />
        <FeedDoAgente loop={loop} agora={estado.agora} status={status} />
      </div>
      <Metricas loop={loop} />
    </div>
  );
}

function Trilha({ nome, ir }: { nome: string; ir: Ir }) {
  return (
    <div className="trilha">
      <button type="button" className="link" onClick={() => ir({ tela: 'loops' })}>
        Loops
      </button>
      <span className="sutil">›</span>
      <span className="mono">{nome}</span>
    </div>
  );
}

// ─── cabeçalho ───────────────────────────────────────────────────────────────

function Cabecalho({ estado, ocupado, executar, ir }: { estado: EstadoDoLoop; ocupado: boolean; executar: (a: AcaoDoLoop) => void; ir: Ir }) {
  const agoraMs = useTique(1000);
  const { loop, status, agora } = estado;
  const etapas = todas(loop);
  const feitas = etapas.filter((e) => e.status === 'entregue').length;
  const pct = etapas.length ? Math.round((feitas / etapas.length) * 100) : 0;
  const it = loop.iteracao;
  const proxima = etapas.find((e) => e.status !== 'entregue' && e.numero !== it?.etapa);
  const emCurso = it ? agoraMs - new Date(it.inicio).getTime() : 0;
  const idAtual = it?.passos[it.passoAtual]?.id;
  const passoAtual = idAtual ? { id: idAtual, nome: nomeDoPasso(idAtual) } : undefined;
  const continuar = status === 'pendente' ? 'Iniciar' : 'Continuar';
  return (
    <Cartao className="cabecalho-loop">
      <div className="linha-entre alinhar-topo">
        <div className="titulo-loop">
          <span className={`icone-loop tom-${TOM_DO_STATUS[status]}`}>
            <Icone nome={status === 'executando' ? 'play' : status === 'concluido' ? 'check' : status === 'pausado' ? 'pausa' : 'loop'} />
          </span>
          <div>
            <div className="linha">
              <h1 className="mono">{loop.nome}</h1>
              <PillDeStatus status={status} />
              {estado.pausaPedida && status === 'executando' && <span className="pill tom-ambar">pausa ao fim do passo</span>}
            </div>
            <p className="sutil">{loop.titulo}</p>
            <AgenteDoLoop estado={estado} />
            <OrcamentoDoLoop estado={estado} />
          </div>
        </div>
        <div className="acoes">
          <Botao icone="terminal" onClick={() => ir({ tela: 'etapa', nome: loop.nome })}>
            Abrir logs
          </Botao>
          {status === 'rascunho' && (
            <>
              <Botao tipo="perigo" icone="lixo" desativado={ocupado} onClick={() => executar('descartar')}>
                Descartar
              </Botao>
              <Botao tipo="primario" icone="aprovar" desativado={ocupado} onClick={() => executar('aprovar')}>
                Aprovar plano
              </Botao>
            </>
          )}
          {status === 'executando' && (
            <>
              <Botao tipo="perigo" icone="parar" desativado={ocupado} onClick={() => executar('parar')}>
                Parar
              </Botao>
              <Botao tipo="primario" icone="pausa" desativado={ocupado} onClick={() => executar('pausar')}>
                {estado.pausaPedida ? 'Cancelar pausa' : 'Pausar'}
              </Botao>
            </>
          )}
          {['pendente', 'pausado', 'falhou', 'interrompido', 'aguardando'].includes(status) && (
            <Botao
              tipo="primario"
              icone="play"
              desativado={ocupado || estado.impedimentos.length > 0}
              titulo={estado.impedimentos.join('; ') || undefined}
              onClick={() => executar('iniciar')}
            >
              {continuar}
            </Botao>
          )}
        </div>
      </div>

      <div className="progresso-geral">
        <div className="linha">
          <strong className="numero-grande">
            {feitas} de {etapas.length} etapas
          </strong>
          <span className="sutil mono">{pct}%</span>
        </div>
        <div className="barra-fases">
          {loop.fases.map((f) => {
            const prontas = f.etapas.filter((e) => e.status === 'entregue').length;
            const temAtual = f.etapas.some((e) => e.numero === it?.etapa);
            return (
              <div key={f.nome} className="segmento" style={{ flexGrow: f.etapas.length }}>
                <Barra valor={prontas} total={f.etapas.length} ativo={temAtual && status === 'executando' ? 1 : 0} />
                <span className={classes('mono pequeno', temAtual ? 'tom-texto-ciano' : 'sutil')}>
                  {f.nome} {prontas}/{f.etapas.length}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="numeros">
        <Numero rotulo="Tempo" valor={duracao(loop.totais.duracaoMs + (status === 'executando' ? emCurso : 0))} />
        <Numero rotulo="Custo" valor={gasto(loop.totais.custo, loop.totais.tokens, loop.config.agente)} />
        <Numero rotulo="Iteração" valor={it ? `${it.numero} de ${etapas.length}` : `${loop.totais.iteracoes} feitas`} />
        <Numero
          rotulo="Agora"
          destaque
          valor={
            it && passoAtual
              ? `${passoAtual.nome}${agora?.passoDesde ? ` · ${ha(agora.passoDesde, agoraMs)}` : ''}${agora?.tarefas && passoAtual.id === 'aplicar' ? ` · ${agora.tarefas.feitas}/${agora.tarefas.total} tarefas` : ''}`
              : status === 'concluido'
                ? 'tudo entregue'
                : '–'
          }
        />
        <Numero rotulo="Depois" valor={proxima ? `${proxima.numero} ${proxima.titulo}` : '–'} />
      </div>
    </Cartao>
  );
}

/** Os limites do orçamento com o quanto já foi usado; com o loop parado, dá para editar. */
function OrcamentoDoLoop({ estado }: { estado: EstadoDoLoop }) {
  const [editando, setEditando] = useState<TextoDoOrcamento>();
  const [erro, setErro] = useState<string>();
  const { loop, status, orcamento, orcamentoSemMedida } = estado;
  const agente = loop.config.agente ?? 'claude';
  if (editando)
    return (
      <div className="troca-de-agente">
        <CamposDeOrcamento agente={agente} valor={editando} aoMudar={setEditando} />
        <div className="linha">
          <Botao onClick={() => (setEditando(undefined), setErro(undefined))}>Cancelar</Botao>
          <Botao
            tipo="primario"
            icone="check"
            onClick={async () => {
              const lido = lerOrcamento(editando);
              if (lido.erro || !lido.valor) return setErro(lido.erro);
              const r = await api().definirOrcamento(loop.nome, lido.valor);
              if (!r.ok) return setErro(r.erro);
              setEditando(undefined);
            }}
          >
            Salvar orçamento
          </Botao>
          {erro && <span className="tom-texto-vermelho pequeno">{erro}</span>}
        </div>
      </div>
    );
  return (
    <div className="orcamento-do-loop">
      <span className="sutil pequeno">orçamento</span>
      {!orcamento.length && <span className="mono pequeno">sem limites</span>}
      {orcamento.map((l) => {
        const tom = l.fracao >= 1 ? 'vermelho' : l.fracao >= 0.8 ? 'ambar' : 'verde';
        return (
          <span key={l.chave} className="limite" title={`${l.nome}: ${l.texto}`}>
            <span className="mono pequeno">{l.texto}</span>
            <span className="barrinha">
              <span className={`tom-fundo-${tom}`} style={{ width: `${Math.min(100, l.fracao * 100)}%` }} />
            </span>
          </span>
        );
      })}
      {orcamentoSemMedida.length > 0 && <span className="tom-texto-ambar pequeno">o agente não informa {orcamentoSemMedida.join(', ')}</span>}
      {status !== 'executando' && (
        <button type="button" className="link pequeno" onClick={() => setEditando(textoVazio(loop.config.orcamento))}>
          {orcamento.length ? 'editar' : 'definir'}
        </button>
      )}
    </div>
  );
}

/** O agente e o modelo do loop; com o loop parado, dá para trocar. */
function AgenteDoLoop({ estado }: { estado: EstadoDoLoop }) {
  const info = usePolling(() => api().agentes(), 60_000);
  const [editando, setEditando] = useState<Escolha>();
  const [erro, setErro] = useState<string>();
  const { loop, status } = estado;
  const agente = loop.config.agente ?? 'claude';
  const nome = info?.agentes.find((a) => a.id === agente)?.nome ?? agente;
  if (editando && info)
    return (
      <div className="troca-de-agente">
        <SeletorDeAgente info={info} valor={editando} aoMudar={setEditando} />
        <div className="linha">
          <Botao onClick={() => (setEditando(undefined), setErro(undefined))}>Cancelar</Botao>
          <Botao
            tipo="primario"
            icone="check"
            onClick={async () => {
              const r = await api().trocarAgente(loop.nome, editando.agente, editando.modelo);
              if (!r.ok) return setErro(r.erro);
              setEditando(undefined);
            }}
          >
            Usar neste loop
          </Botao>
          {erro && <span className="tom-texto-vermelho pequeno">{erro}</span>}
        </div>
      </div>
    );
  return (
    <div className="linha agente-do-loop">
      <span className="sutil pequeno">agente</span>
      <span className="mono pequeno">
        {nome}
        {loop.config.modelo ? ` · ${loop.config.modelo}` : ' · modelo padrão'}
      </span>
      {status !== 'executando' && info && (
        <button type="button" className="link pequeno" onClick={() => setEditando({ agente, modelo: loop.config.modelo ?? '' })}>
          trocar
        </button>
      )}
      <span className="sutil pequeno">· branch</span>
      <span className="mono pequeno">{loop.config.branch ?? 'a atual'}</span>
      {loop.config.qualidade && (
        <span className="sutil pequeno" title="garantias de qualidade deste loop">
          · critérios{loop.config.qualidade.revisar ? ' · revisão' : ''}
          {loop.config.qualidade.exigirTestes ? ' · testes obrigatórios' : ''}
          {loop.config.aprovarFases ? ' · aprovação por fase' : ''}
        </span>
      )}
    </div>
  );
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="numero">
      <span className="sutil">{rotulo}</span>
      <strong className={classes('mono', destaque && 'tom-texto-ciano')}>{valor}</strong>
    </div>
  );
}

// ─── revisão da fase ─────────────────────────────────────────────────────────

/** A fase entregue que espera aprovação: o que foi entregue e as duas decisões possíveis. */
function RevisaoDaFase({ estado, executar, ocupado }: { estado: EstadoDoLoop; executar: (a: AcaoDoLoop) => Promise<void>; ocupado: boolean }) {
  const { loop } = estado;
  const a = loop.aprovacaoDeFase!;
  const fase = loop.fases[a.indice];
  const [ajustes, setAjustes] = useState<string>();
  const [erro, setErro] = useState<string>();
  const custo = (fase?.etapas ?? []).reduce((s, e) => s + (e.custo ?? 0), 0);
  const duracaoDaFase = (fase?.etapas ?? []).reduce((s, e) => s + (e.duracaoMs ?? 0), 0);
  const anteriores = (loop.fasesAprovadas ?? []).filter((d) => d.fase === a.fase && d.decisao === 'ajustes');
  return (
    <Cartao destaque="magenta" className="revisao-da-fase">
      <div className="linha-entre alinhar-topo">
        <div>
          <span className="sobretitulo tom-texto-magenta">AGUARDANDO VOCÊ · REVISÃO DA FASE {a.indice + 1}</span>
          <h2>A fase "{a.fase}" foi entregue</h2>
          <p className="sutil">
            Revise o que foi entregue antes de seguir{a.proxima ? ` para a fase "${a.proxima}"` : ''}: aprove ou peça ajustes (eles viram uma etapa nova no
            fim desta fase). {fase?.etapas.length} etapa(s) · {duracao(duracaoDaFase)} · {gasto(custo, (fase?.etapas ?? []).reduce((t, e) => t + tokensDas(e.sessoes ?? []), 0), loop.config.agente)}
          </p>
        </div>
      </div>
      <ul className="etapas-da-fase">
        {fase?.etapas.map((e) => {
          const avisos = (e.passos ?? []).filter((p) => p.situacao === 'aviso');
          return (
            <li key={e.numero}>
              <Marcador situacao={avisos.length ? 'aviso' : 'ok'} tamanho="pequeno" />
              <span className="cortado">
                <span className="sutil mono">{e.numero}</span> {e.titulo}
              </span>
              <span className="mono pequeno tom-texto-ambar">{e.commit ?? '—'}</span>
              <span className="sutil pequeno">{avisos.length ? avisos.map((p) => `${nomeDoPasso(p.id)}: ${p.detalhe ?? 'aviso'}`).join(' · ') : 'sem avisos'}</span>
            </li>
          );
        })}
      </ul>
      {anteriores.length > 0 && <small className="sutil">Ajustes já pedidos nesta fase: {anteriores.map((d) => `"${d.comentario}"`).join(', ')}</small>}
      {ajustes === undefined ? (
        <div className="linha">
          <Botao
            tipo="primario"
            icone="play"
            desativado={ocupado}
            onClick={async () => {
              await executar('aprovarFase');
              await executar('iniciar');
            }}
          >
            Aprovar e continuar
          </Botao>
          <Botao icone="aprovar" desativado={ocupado} onClick={() => executar('aprovarFase')}>
            Só aprovar
          </Botao>
          <Botao desativado={ocupado} onClick={() => setAjustes('')}>
            Pedir ajustes
          </Botao>
        </div>
      ) : (
        <div className="pilha-pequena">
          <textarea rows={4} placeholder="O que precisa mudar nesta fase? Seja específico: vira a descrição de uma etapa nova." value={ajustes} onChange={(e) => setAjustes(e.target.value)} />
          <div className="linha">
            <Botao onClick={() => (setAjustes(undefined), setErro(undefined))}>Cancelar</Botao>
            <Botao
              tipo="primario"
              icone="play"
              desativado={ocupado || !ajustes.trim()}
              onClick={async () => {
                const r = await api().pedirAjustes(loop.nome, ajustes);
                if (!r.ok) return setErro(r.erro);
                setAjustes(undefined);
                await executar('iniciar');
              }}
            >
              Enviar ajustes e continuar
            </Botao>
            {erro && <span className="tom-texto-vermelho pequeno">{erro}</span>}
          </div>
        </div>
      )}
    </Cartao>
  );
}

// ─── faixa de alerta ─────────────────────────────────────────────────────────

function FaixaDeAlerta({ estado }: { estado: EstadoDoLoop }) {
  const { loop, status, agora } = estado;
  const u = loop.ultimaExecucao;
  if (status === 'aguardando')
    return (
      <div className="faixa faixa-magenta faixa-grande">
        <Icone nome="aviso" tamanho={20} />
        <div>
          <strong>Aguardando você</strong>
          <span>{u?.oQueFazer ?? 'o loop precisa de uma pessoa para continuar'}</span>
          {u?.motivo && <small className="mono">motivo: {u.motivo}</small>}
        </div>
      </div>
    );
  if (status === 'falhou')
    return (
      <div className="faixa faixa-vermelho">
        <Icone nome="x" />
        <div>
          <strong>O loop falhou</strong>
          <span>{u?.motivo ?? 'veja os logs da etapa'}</span>
          {u?.oQueFazer && <small>{u.oQueFazer}</small>}
        </div>
      </div>
    );
  if (status === 'interrompido')
    return (
      <div className="faixa faixa-cinza">
        <Icone nome="parar" />
        <div>
          <strong>Interrompido</strong>
          <span>{u?.motivo ?? 'o vigia parou sem terminar'} · continuar retoma do passo em que parou.</span>
        </div>
      </div>
    );
  if (status === 'pausado')
    return (
      <div className="faixa faixa-ambar">
        <Icone nome="pausa" />
        <div>
          <strong>{/orçamento/.test(u?.motivo ?? '') ? 'Pausado pelo orçamento' : 'Pausado'}</strong>
          <span>{u?.motivo ?? 'Continuar retoma do passo em que parou.'}</span>
          {u?.oQueFazer && <small>{u.oQueFazer}</small>}
        </div>
      </div>
    );
  if (status === 'rascunho')
    return (
      <div className="faixa faixa-cinza">
        <Icone nome="aprovar" />
        <div>
          <strong>Plano em rascunho</strong>
          <span>
            Revise as fases e as etapas abaixo (e o arquivo .aikit/loops/{loop.nome}/plano.md). Aprove para poder iniciar.
          </span>
        </div>
      </div>
    );
  if (status === 'executando' && agora?.aviso)
    return (
      <div className="faixa faixa-ambar">
        <Icone nome="aviso" />
        <div>
          <strong>Aviso</strong>
          <span>{agora.aviso}</span>
        </div>
      </div>
    );
  return null;
}

// ─── grafo de fases ──────────────────────────────────────────────────────────

function situacaoDaEtapa(e: Etapa, loop: Loop, status: StatusLoop): { situacao: 'ok' | 'rodando' | 'falhou' | 'aviso' | 'pendente'; tom: string } {
  if (e.status === 'entregue') return { situacao: 'ok', tom: 'verde' };
  if (loop.iteracao?.etapa === e.numero) {
    if (status === 'executando') return { situacao: 'rodando', tom: 'ciano' };
    if (status === 'falhou') return { situacao: 'falhou', tom: 'vermelho' };
    if (status === 'aguardando') return { situacao: 'aviso', tom: 'magenta' };
    return { situacao: 'aviso', tom: 'ambar' };
  }
  return { situacao: 'pendente', tom: 'cinza' };
}

function Grafo({ loop, status, agora, ir, aoEditar }: { loop: Loop; status: StatusLoop; agora?: Agora; ir: Ir; aoEditar?: () => void }) {
  const etapas = todas(loop);
  const feitas = etapas.filter((e) => e.status === 'entregue').length;
  const proxima = loop.iteracao ? etapas.find((e) => e.numero === loop.iteracao!.etapa + 1) : undefined;
  return (
    <div className="pilha-pequena">
      <div className="linha-entre">
        <div className="linha">
          <h2>Plano</h2>
          <span className="sutil">
            · {plural(loop.fases.length, 'fase', 'fases')} · {feitas} de {etapas.length} etapas entregues
          </span>
          {aoEditar && (
            <button type="button" className="link pequeno" onClick={aoEditar}>
              editar plano
            </button>
          )}
        </div>
        <div className="legenda">
          <span>
            <i className="tom-fundo-verde" /> entregue
          </span>
          <span>
            <i className="tom-fundo-ciano" /> rodando
          </span>
          <span>
            <i className="tom-fundo-magenta" /> aguardando você
          </span>
          <span>
            <i className="tom-fundo-vermelho" /> falhou
          </span>
          <span>
            <i className="vazado" /> pendente
          </span>
        </div>
      </div>
      <div className="grafo" style={{ gridTemplateColumns: `repeat(${loop.fases.length}, minmax(220px, 1fr))` }}>
        {loop.fases.map((f, i) => {
          const prontas = f.etapas.filter((e) => e.status === 'entregue').length;
          const atual = f.etapas.some((e) => e.numero === loop.iteracao?.etapa);
          return (
            <div key={f.nome} className={classes('fase', atual && 'fase-atual')}>
              <div className="linha-entre mono pequeno">
                <span className={atual ? 'tom-texto-ciano' : 'sutil'}>FASE {i + 1}</span>
                <span className={prontas === f.etapas.length ? 'tom-texto-verde' : 'sutil'}>
                  {prontas}/{f.etapas.length}
                </span>
              </div>
              <h3>{f.nome}</h3>
              <Barra valor={prontas} total={f.etapas.length} />
              <ol className="nos">
                {f.etapas.map((e) => {
                  const { situacao, tom } = situacaoDaEtapa(e, loop, status);
                  const recuperada = (e.passos ?? loop.iteracao?.passos ?? []).some((p) => p.recuperacoes?.length) && (e.status === 'entregue' || loop.iteracao?.etapa === e.numero);
                  const ehAtual = loop.iteracao?.etapa === e.numero;
                  const idDoPasso = ehAtual ? loop.iteracao?.passos[loop.iteracao.passoAtual]?.id : undefined;
                  const passo = idDoPasso ? { id: idDoPasso, nome: nomeDoPasso(idDoPasso) } : undefined;
                  return (
                    <li key={e.numero}>
                      <button type="button" className={classes('no', ehAtual && 'no-atual', ehAtual && status === 'executando' && 'pulsa-suave')} onClick={() => ir({ tela: 'etapa', nome: loop.nome, etapa: e.numero })}>
                        <span className={classes('marcador', `tom-${tom}`, `marcador-${situacao}`)}>
                          {situacao === 'ok' ? <Icone nome="check" tamanho={12} /> : situacao === 'rodando' ? <Icone nome="play" tamanho={10} /> : situacao === 'falhou' ? <Icone nome="x" tamanho={12} /> : e.numero}
                        </span>
                        <span className="no-texto">
                          <span className="cortado">
                            <span className="sutil mono">{e.numero}</span> {e.titulo}
                          </span>
                          <small className={classes('cortado', ehAtual ? `tom-texto-${tom}` : 'sutil')}>
                            {e.status === 'entregue'
                              ? `entregue · ${duracao(e.duracaoMs)}`
                              : ehAtual && passo
                                ? `agora · ${passo.nome}${passo.id === 'aplicar' && agora?.tarefas ? ` · ${agora.tarefas.feitas}/${agora.tarefas.total}` : ''}`
                                : proxima?.numero === e.numero && agora?.paralelo
                                  ? 'proposta em paralelo'
                                  : 'pendente'}
                          </small>
                        </span>
                        {recuperada && (
                          <span className="tom-texto-ambar" title="houve recuperação nesta etapa">
                            <Icone nome="recuperado" tamanho={14} />
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ol>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── etapa atual ─────────────────────────────────────────────────────────────

function EtapaAtual({ loop, status, agora, ir }: { loop: Loop; status: StatusLoop; agora?: Agora; ir: Ir }) {
  const agoraMs = useTique(1000);
  const it = loop.iteracao;
  const etapas = todas(loop);
  if (!it) {
    const proxima = etapas.find((e) => e.status !== 'entregue');
    return (
      <Cartao className="etapa-atual">
        <span className="sobretitulo sutil">{proxima ? 'PRÓXIMA ETAPA' : 'ETAPAS'}</span>
        <h2>{proxima ? `${proxima.numero} · ${proxima.titulo}` : 'Todas as etapas foram entregues'}</h2>
        {proxima && <p className="sutil">{proxima.descricao}</p>}
        {!proxima && <p className="sutil">O loop terminou. Os commits e os custos de cada etapa estão em "Etapa e logs".</p>}
      </Cartao>
    );
  }
  const e = etapas.find((x) => x.numero === it.etapa);
  const custo = it.passos.reduce((s, p) => s + p.custo, 0);
  const tomAtual = status === 'executando' ? 'ciano' : TOM_DO_STATUS[status];
  return (
    <Cartao className="etapa-atual">
      <div className="linha-entre alinhar-topo">
        <div>
          <span className={`sobretitulo tom-texto-${tomAtual}`}>
            ETAPA {it.etapa} DE {etapas.length} · {status === 'executando' ? 'EM ANDAMENTO' : status.toUpperCase()}
          </span>
          <h2>{e?.titulo}</h2>
          <code className="spec">specs/{e?.spec}/</code>
          <p className="sutil mono pequeno">
            iniciada {hora(it.inicio)} · {duracao(agoraMs - new Date(it.inicio).getTime())} · {gasto(custo, tokensDas(agora?.sessoes ?? []), loop.config.agente)}
          </p>
        </div>
        <Botao icone="seta" onClick={() => ir({ tela: 'etapa', nome: loop.nome, etapa: it.etapa })}>
          Linha do tempo e logs
        </Botao>
      </div>
      <ol className="stepper">
        {it.passos.map((passo, i) => {
          // os passos da própria iteração: uma iteração antiga tem 7, as novas têm 8 (com o Revisar)
          const p = { id: passo.id, nome: nomeDoPasso(passo.id) };
          const ativo = i === it.passoAtual;
          const situacao = passo?.situacao ?? (ativo && status === 'executando' ? 'rodando' : 'pendente');
          const vivo = ativo && status === 'executando';
          const tempo = vivo && agora?.passoDesde ? agoraMs - agora.passoDesde : passo?.duracaoMs;
          return (
            <li key={p.id} className={classes('passo', vivo && 'passo-ativo', situacao === 'pendente' && 'apagado')}>
              <Marcador situacao={vivo ? 'rodando' : situacao} numero={i + 1} />
              <div className="passo-corpo">
                <div className="linha-entre">
                  <span className="linha">
                    <span className={vivo ? 'tom-texto-ciano forte' : undefined}>{p.nome}</span>
                    {passo?.recuperacoes?.length ? (
                      <span className="selo tom-ambar">
                        <Icone nome="recuperado" tamanho={12} /> recuperado
                      </span>
                    ) : null}
                    {passo && passo.tentativas > 1 && <span className="sutil pequeno">{passo.tentativas} tentativas</span>}
                    {passo?.situacao === 'pulado' && <span className="sutil pequeno">pulado</span>}
                  </span>
                  <span className="mono pequeno sutil">
                    <span className={vivo ? 'tom-texto-ciano' : undefined}>{tempo !== undefined && situacao !== 'pendente' ? duracaoCurta(tempo) : ''}</span>
                    <span className="coluna-custo">{situacao === 'pendente' ? '' : gasto(passo?.custo, tokensDas(agora?.sessoes ?? [], p.id), loop.config.agente)}</span>
                  </span>
                </div>
                {vivo && p.id === 'aplicar' && agora?.tarefas && (
                  <div className="tarefas">
                    <div className="linha">
                      <Barra valor={agora.tarefas.feitas} total={agora.tarefas.total} tom="ciano" />
                      <span className="mono pequeno tom-texto-ciano">
                        {agora.tarefas.feitas}/{agora.tarefas.total} tarefas
                      </span>
                    </div>
                    {agora.tarefas.atual && <span className="sutil pequeno">{agora.tarefas.atual}</span>}
                  </div>
                )}
                {passo?.detalhe && !vivo && passo.situacao !== 'pendente' && <span className="sutil pequeno">{passo.detalhe}</span>}
              </div>
            </li>
          );
        })}
      </ol>
      {agora?.paralelo && (
        <div className="paralelo">
          <Icone nome="paralelo" />
          <span className="sutil">Em paralelo</span>
          <strong>{agora.paralelo}</strong>
        </div>
      )}
    </Cartao>
  );
}

// ─── atividade do agente ─────────────────────────────────────────────────────

function FeedDoAgente({ loop, agora, status }: { loop: Loop; agora?: Agora; status: StatusLoop }) {
  const atividades = (agora?.atividades ?? []).slice(-12);
  const sessoes = agora?.sessoes ?? [];
  const custo = sessoes.reduce((s, x) => s + x.custo, 0);
  return (
    <Cartao className="feed">
      <div className="linha-entre">
        <div className="linha">
          <h2>Atividade do agente</h2>
          {status === 'executando' && <span className="pill tom-ciano pulsa">ao vivo</span>}
        </div>
        {agora?.sessaoAtual && (
          <span className="mono pequeno sutil">
            {agora.sessaoAtual.rotulo} · {agora.sessaoAtual.turnos} turnos
          </span>
        )}
      </div>
      <ul className="atividades">
        {!atividades.length && (
          <li className="sutil vazia">{status === 'executando' ? 'esperando a primeira ação do agente…' : 'o agente não está rodando agora'}</li>
        )}
        {atividades.map((a, i) => (
          <li key={`${a.em}-${i}`} className={classes(i === atividades.length - 1 && status === 'executando' && 'ultima')}>
            <span className="mono sutil">{hora(a.em)}</span>
            <span className="mono ferramenta">{a.tipo === 'ferramenta' ? a.ferramenta : 'Claude'}</span>
            <span className={a.tipo === 'texto' ? 'fala' : 'mono cortado'}>{a.tipo === 'texto' ? `"${a.texto}"` : a.texto}</span>
          </li>
        ))}
      </ul>
      <div className="rodape-cartao sutil">
        {sessoes.length ? `${plural(sessoes.length, 'sessão', 'sessões')} nesta etapa · ${gasto(custo, tokensDas(sessoes), loop.config.agente)}` : `${plural(loop.totais.sessoes, 'sessão', 'sessões')} no loop`}
        {agora?.espera && <span className="tom-texto-ambar"> · {agora.espera}</span>}
      </div>
    </Cartao>
  );
}

// ─── métricas ────────────────────────────────────────────────────────────────

function Metricas({ loop }: { loop: Loop }) {
  const t = loop.totais;
  const cartoes: { rotulo: string; valor: string; detalhe: string; tom?: string }[] = [
    { rotulo: 'Iterações', valor: String(t.iteracoes), detalhe: `${t.entregues} entregues` },
    { rotulo: 'Sessões do agente', valor: String(t.sessoes), detalhe: t.sessoes ? `${t.turnos} turnos · média ${gasto(t.custo / t.sessoes, (t.tokens ?? 0) / t.sessoes, loop.config.agente)}` : 'nenhuma ainda' },
    { rotulo: 'Verificações', valor: String(t.verificacoes), detalhe: 'build, lint, tipos e testes' },
    { rotulo: 'Correções', valor: String(t.correcoes), detalhe: 'ajustes feitos depois de verificar' },
    {
      rotulo: 'Recuperações',
      valor: `${t.recuperacoesResolvidas}/${t.recuperacoes}`,
      detalhe: t.recuperacoes ? (t.recuperacoesResolvidas === t.recuperacoes ? 'todas resolvidas sozinho' : `${t.recuperacoes - t.recuperacoesResolvidas} precisaram de ajuda`) : 'nenhuma falha',
      tom: t.recuperacoes && t.recuperacoesResolvidas === t.recuperacoes ? 'verde' : t.recuperacoes ? 'ambar' : undefined,
    },
    { rotulo: 'Commits', valor: String(t.commits), detalhe: t.commits ? 'propostas e entregas' : 'sem git ou nada commitado' },
  ];
  return (
    <div className="metricas">
      {cartoes.map((c) => (
        <Cartao key={c.rotulo} className="metrica">
          <span className="sutil">{c.rotulo}</span>
          <strong className={classes('mono', c.tom && `tom-texto-${c.tom}`)}>{c.valor}</strong>
          <span className="sutil pequeno cortado">{c.detalhe}</span>
        </Cartao>
      ))}
    </div>
  );
}

