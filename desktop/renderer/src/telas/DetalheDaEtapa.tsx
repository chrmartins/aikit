import { useEffect, useMemo, useRef, useState } from 'react';
import { NIVEIS, nomeDoPasso, type Evento, type Nivel, type Recuperacao, type ResumoPasso, type Sessao } from '../../../../core/src/loops/tipos.js';
import type { Ir } from '../App.tsx';
import { api, classes, duracao, duracaoCurta, gasto, hora, plural, tokensDas, usd, usePolling, useTique } from '../apoio.ts';
import { Botao, Cartao, Icone, Marcador, PillDeStatus, Vazio } from '../componentes.tsx';

const ROTULO_DO_NIVEL: Record<Nivel, string> = {
  info: 'INFO',
  ok: 'OK',
  aviso: 'AVISO',
  erro: 'ERRO',
  passo: 'PASSO',
  claude: 'CLAUDE',
  comando: 'COMANDO',
  saida: 'SAÍDA',
};

export function DetalheDaEtapa({ nome, numero, ir }: { nome: string; numero?: number; ir: Ir }) {
  const estado = usePolling(() => api().lerLoop(nome), 1000, [nome]);
  const [escolhida, setEscolhida] = useState<number | undefined>(numero);
  const agoraMs = useTique(1000);

  if (estado === undefined) return <div className="carregando">carregando…</div>;
  if (estado === null) return <Vazio titulo={`O loop "${nome}" não existe mais`} />;

  const { loop, status, agora } = estado;
  const etapas = loop.fases.flatMap((f) => f.etapas);
  const it = loop.iteracao;
  const alvo = escolhida ?? it?.etapa ?? [...etapas].reverse().find((e) => e.status === 'entregue')?.numero ?? etapas[0]?.numero;
  const etapa = etapas.find((e) => e.numero === alvo);
  const atual = it?.etapa === alvo;

  // passos: da iteração em andamento, ou o resumo guardado na entrega
  const passos: (ResumoPasso & { ativo?: boolean })[] = atual && it
    ? it.passos.map((feito, i): ResumoPasso & { ativo?: boolean } => {
        const ativo = i === it.passoAtual && status === 'executando';
        return {
          ...feito,
          ativo,
          situacao: ativo && feito.situacao === 'pendente' ? 'rodando' : feito.situacao,
          duracaoMs: ativo && agora?.passoDesde ? agoraMs - agora.passoDesde : feito.duracaoMs,
        };
      })
    : (etapa?.passos ?? []);
  const sessoes: Sessao[] = atual ? (agora?.sessoes ?? []) : (etapa?.sessoes ?? []);

  return (
    <div className="pilha">
      <div className="linha-entre">
        <div className="trilha">
          <button type="button" className="link" onClick={() => ir({ tela: 'loops' })}>
            Loops
          </button>
          <span className="sutil">›</span>
          <button type="button" className="link mono" onClick={() => ir({ tela: 'loop', nome })}>
            {nome}
          </button>
          <span className="sutil">›</span>
          <span>etapa {alvo}</span>
        </div>
        <div className="abas">
          <button type="button" className="aba" onClick={() => ir({ tela: 'loop', nome })}>
            Visão geral
          </button>
          <button type="button" className="aba ativa">
            Etapa e logs
          </button>
        </div>
      </div>

      <Cartao className="cabecalho-etapa">
        <div className="linha-entre alinhar-topo">
          <div>
            <div className="linha">
              <select className="seletor" value={alvo} onChange={(ev) => setEscolhida(Number(ev.target.value))}>
                {loop.fases.map((f) => (
                  <optgroup key={f.nome} label={f.nome}>
                    {f.etapas.map((e) => (
                      <option key={e.numero} value={e.numero}>
                        {e.numero} · {e.titulo} {e.status === 'entregue' ? '✔' : it?.etapa === e.numero ? '▶' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {atual ? <PillDeStatus status={status} /> : etapa?.status === 'entregue' ? <span className="pill tom-verde"><span className="ponto" />entregue</span> : <span className="pill tom-cinza"><span className="ponto" />pendente</span>}
            </div>
            <h1>{etapa?.titulo}</h1>
            <p className="sutil">{etapa?.descricao}</p>
          </div>
          {etapa?.status === 'entregue' && (
            <div className="entrega">
              <div className="numero">
                <span className="sutil">Commit</span>
                <strong className="mono tom-texto-ambar">{etapa.commit ?? 'sem commit'}</strong>
              </div>
              <div className="numero">
                <span className="sutil">Duração</span>
                <strong className="mono">{duracao(etapa.duracaoMs)}</strong>
              </div>
              <div className="numero">
                <span className="sutil">Custo</span>
                <strong className="mono">{gasto(etapa.custo, tokensDas(etapa.sessoes ?? []), loop.config.agente)}</strong>
              </div>
            </div>
          )}
        </div>
      </Cartao>

      <div className="duas-colunas larga-esquerda">
        <Cartao>
          <h2>Linha do tempo</h2>
          {!passos.length ? (
            <p className="sutil">Esta etapa ainda não começou.</p>
          ) : (
            <ol className="linha-do-tempo">
              {passos.map((p, i) => (
                <li key={p.id} className={classes('evento-passo', p.situacao === 'pendente' && 'apagado', p.ativo && 'passo-ativo')}>
                  <Marcador situacao={p.situacao} numero={i + 1} />
                  <div className="passo-corpo">
                    <div className="linha-entre">
                      <span className="linha">
                        <strong className={p.ativo ? 'tom-texto-ciano' : undefined}>{nomeDoPasso(p.id)}</strong>
                        {p.tentativas > 1 && <span className="sutil pequeno">{plural(p.tentativas, 'tentativa', 'tentativas')}</span>}
                      </span>
                      <span className="mono pequeno sutil">
                        {p.situacao !== 'pendente' ? duracaoCurta(p.duracaoMs) : ''}
                        <span className="coluna-custo">{p.situacao === 'pendente' ? '' : gasto(p.custo, tokensDas(sessoes, p.id), loop.config.agente)}</span>
                      </span>
                    </div>
                    {p.detalhe && <span className="sutil pequeno">{p.detalhe}</span>}
                    {p.recuperacoes?.map((r) => <CartaoDeRecuperacao key={r.numero} r={r} />)}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Cartao>
        <Cartao>
          <div className="linha-entre">
            <h2>Sessões do agente</h2>
            <span className="sutil pequeno mono">{gasto(sessoes.reduce((s, x) => s + x.custo, 0), tokensDas(sessoes), loop.config.agente)}</span>
          </div>
          {!sessoes.length ? (
            <p className="sutil">Nenhuma sessão registrada para esta etapa.</p>
          ) : (
            <table className="tabela">
              <thead>
                <tr>
                  <th>sessão</th>
                  <th>turnos</th>
                  <th>duração</th>
                  <th>gasto</th>
                </tr>
              </thead>
              <tbody>
                {sessoes.map((s) => (
                  <tr key={`${s.rotulo}-${s.inicio}`} className={s.ok ? undefined : 'tom-texto-vermelho'} title={s.erro || undefined}>
                    <td className="mono">
                      {s.ok ? '✔' : '✖'} {s.rotulo}
                    </td>
                    <td className="mono">{s.turnos}</td>
                    <td className="mono">{duracaoCurta(s.duracaoMs)}</td>
                    <td className="mono" title={s.agente ? `${s.agente}${s.modelo ? ` · ${s.modelo}` : ''}` : undefined}>
                      {gasto(s.custo, s.tokens, loop.config.agente)}
                      {s.premium !== undefined ? ` · ${s.premium} premium` : ''}
                    </td>
                  </tr>
                ))}
                {atual && agora?.sessaoAtual && (
                  <tr className="tom-texto-ciano">
                    <td className="mono">▶ {agora.sessaoAtual.rotulo}</td>
                    <td className="mono">{agora.sessaoAtual.turnos}</td>
                    <td className="mono">{duracaoCurta(agoraMs - agora.sessaoAtual.inicio)}</td>
                    <td className="mono">…</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </Cartao>
      </div>

      <ConsoleDeLogs nome={nome} etapa={alvo} />
    </div>
  );
}

function CartaoDeRecuperacao({ r }: { r: Recuperacao }) {
  return (
    <div className={classes('recuperacao', r.resolvida ? 'resolvida' : 'nao-resolvida')}>
      <div className="linha-entre">
        <strong className={r.resolvida ? 'tom-texto-ambar' : 'tom-texto-vermelho'}>
          <Icone nome="recuperado" tamanho={13} /> Recuperação {r.numero} · {r.resolvida ? 'resolvida' : r.precisaPessoa ? 'precisa de uma pessoa' : 'não resolveu'}
        </strong>
        <span className="mono pequeno sutil">
          {hora(r.em)}{r.custo ? ` · ${usd(r.custo)}` : ''}
        </span>
      </div>
      <dl>
        <dt>erro</dt>
        <dd className="mono">{r.erro}</dd>
        {r.causa && (
          <>
            <dt>causa</dt>
            <dd>{r.causa}</dd>
          </>
        )}
        {r.oQueFez && (
          <>
            <dt>correção</dt>
            <dd>{r.oQueFez}</dd>
          </>
        )}
      </dl>
    </div>
  );
}

// ─── console de logs ─────────────────────────────────────────────────────────

function ConsoleDeLogs({ nome, etapa }: { nome: string; etapa?: number }) {
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [niveis, setNiveis] = useState<Set<Nivel>>(new Set(NIVEIS));
  const [busca, setBusca] = useState('');
  const [soEtapa, setSoEtapa] = useState(true);
  const [seguir, setSeguir] = useState(true);
  const lista = useRef<HTMLDivElement>(null);
  const total = useRef(0);

  // lê o log aos poucos: só o que chegou desde a última leitura
  useEffect(() => {
    let vivo = true;
    total.current = 0;
    setEventos([]);
    let timer: ReturnType<typeof setTimeout>;
    const ler = async () => {
      const r = await api().eventos(nome, total.current);
      if (!vivo) return;
      if (r.total < total.current) {
        total.current = 0;
        setEventos([]);
      } else if (r.eventos.length) {
        total.current = r.total;
        setEventos((atual) => [...atual, ...r.eventos].slice(-5000));
      }
      timer = setTimeout(ler, 1000);
    };
    void ler();
    return () => {
      vivo = false;
      clearTimeout(timer);
    };
  }, [nome]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return eventos.filter((e) => niveis.has(e.nivel) && (!soEtapa || etapa === undefined || e.etapa === etapa || e.etapa === undefined) && (!termo || e.texto.toLowerCase().includes(termo)));
  }, [eventos, niveis, busca, soEtapa, etapa]);

  useEffect(() => {
    if (seguir && lista.current) lista.current.scrollTop = lista.current.scrollHeight;
  }, [visiveis, seguir]);

  const alternar = (n: Nivel) => {
    const novo = new Set(niveis);
    if (novo.has(n)) novo.delete(n);
    else novo.add(n);
    setNiveis(novo);
  };
  const erros = visiveis.filter((e) => e.nivel === 'erro').length;

  return (
    <Cartao className="console">
      <div className="linha-entre console-topo">
        <div className="linha">
          <h2>Console</h2>
          <span className="sutil pequeno">
            {visiveis.length} de {eventos.length} linhas{erros ? ` · ` : ''}
            {erros ? <span className="tom-texto-vermelho">{plural(erros, 'erro', 'erros')}</span> : null}
          </span>
        </div>
        <div className="linha">
          <input className="busca" placeholder="Buscar no log…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <label className="alternador">
            <input type="checkbox" checked={soEtapa} onChange={(e) => setSoEtapa(e.target.checked)} /> só esta etapa
          </label>
          <Botao tipo={seguir ? 'secundario' : 'primario'} icone={seguir ? 'pausa' : 'play'} onClick={() => setSeguir(!seguir)}>
            {seguir ? 'Pausar rolagem' : 'Seguir o fim'}
          </Botao>
        </div>
      </div>
      <div className="niveis">
        {NIVEIS.map((n) => (
          <button key={n} type="button" className={classes('chip', `nivel-${n}`, niveis.has(n) && 'ligado')} onClick={() => alternar(n)}>
            {ROTULO_DO_NIVEL[n]}
          </button>
        ))}
      </div>
      <div
        ref={lista}
        className="console-linhas mono"
        onScroll={(e) => {
          const el = e.currentTarget;
          const noFim = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          if (!noFim && seguir) setSeguir(false);
        }}
      >
        {!visiveis.length && <div className="sutil">nada para mostrar com estes filtros</div>}
        {visiveis.map((e, i) => (
          <div key={`${e.em}-${i}`} className={classes('console-linha', `nivel-${e.nivel}`)}>
            <span className="sutil">{hora(e.em)}</span>
            <span className="nivel">{ROTULO_DO_NIVEL[e.nivel]}</span>
            <span className="texto">{e.texto}</span>
          </div>
        ))}
      </div>
    </Cartao>
  );
}
