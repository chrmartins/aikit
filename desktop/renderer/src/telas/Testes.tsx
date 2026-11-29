import { useEffect, useRef, useState } from 'react';
import type { TipoDeTeste } from '../../../../core/src/config.js';
import type { EstagioExecutado, RegistroDeTeste, SuiteExecutada } from '../../../../core/src/esteira/execucao.js';
import { api, classes, duracao, duracaoCurta, ha, usePolling, useTique } from '../apoio.ts';
import { Barra, Botao, Cartao, Icone, Marcador, Pill, ROTULO_DO_DESFECHO, TOM_DA_SITUACAO, TOM_DO_DESFECHO, Vazio } from '../componentes.tsx';

/** Os mesmos valores e regras do core (config.ts e esteira/execucao.ts), sem importar código de Node na tela. */
const TIPOS_DE_TESTE: TipoDeTeste[] = ['unitario', 'funcional', 'integrado'];
const NOME_DO_TIPO: Record<TipoDeTeste, string> = { unitario: 'unitários', funcional: 'funcionais', integrado: 'integrados' };

const passosDoEstagio = (e: EstagioExecutado) => [e.preparo, ...e.suites, e.encerramento].filter((x): x is SuiteExecutada => !!x);

function situacaoDoEstagio(e: EstagioExecutado): SuiteExecutada['situacao'] {
  const s = [e.preparo, ...e.suites].filter((x): x is SuiteExecutada => !!x).map((x) => x.situacao);
  if (s.includes('falhou')) return 'falhou';
  if (s.includes('rodando') || e.encerramento?.situacao === 'rodando') return 'rodando';
  if (s.every((x) => x === 'pulado')) return 'pulado';
  if (s.every((x) => x === 'pendente')) return 'pendente';
  if (s.some((x) => x === 'pendente')) return 'rodando';
  return s.includes('aviso') || e.encerramento?.situacao === 'aviso' ? 'aviso' : 'ok';
}

const nomeDosTipos = (tipos: TipoDeTeste[]) => (tipos.length ? tipos.map((t) => NOME_DO_TIPO[t]).join(' + ') : 'esteira completa');

export function Testes({ inicial }: { inicial?: string }) {
  const estagios = usePolling(() => api().esteira(), 4000);
  const execucoes = usePolling(() => api().execucoes(), 2000);
  const [marcados, setMarcados] = useState<Set<TipoDeTeste>>(new Set(TIPOS_DE_TESTE));
  const [selecionada, setSelecionada] = useState<string | undefined>(inicial);
  const [erro, setErro] = useState<string>();
  const registro = usePolling(() => (selecionada ? api().execucao(selecionada) : Promise.resolve(null)), 500, [selecionada]);
  const exibida = registro ?? (selecionada ? undefined : execucoes?.[0]);

  if (!estagios) return <div className="carregando">carregando…</div>;
  const disponiveis = TIPOS_DE_TESTE.filter((t) => estagios.some((e) => e.tipo === t));
  const rodando = exibida?.desfecho === 'executando';

  const rodar = async () => {
    setErro(undefined);
    const escolhidos = disponiveis.filter((t) => marcados.has(t));
    if (!escolhidos.length) return setErro('marque pelo menos um tipo de teste');
    const r = await api().rodarTestes(escolhidos.length === disponiveis.length ? [] : escolhidos);
    if (!r.ok) return setErro(r.erro);
    setSelecionada(r.valor);
  };

  return (
    <div className="pilha">
      <div className="cabecalho-pagina">
        <div>
          <h1>Esteira de testes</h1>
          <p className="sutil">Unitários → funcionais → integrados. Uma falha para a esteira; os loops usam a mesma esteira para verificar cada etapa.</p>
        </div>
      </div>

      {!estagios.length ? (
        <Vazio titulo="A esteira ainda não tem estágios">
          Declare os estágios em .aikit/config.json (a tela Status cria um exemplo). Cada estágio tem um tipo (unitario, funcional ou integrado) e as suítes,
          que são comandos do seu projeto.
        </Vazio>
      ) : (
        <div className="duas-colunas larga-esquerda">
          <div className="pilha">
            <Cartao className="rodar-esteira">
              <div className="tipos">
                {TIPOS_DE_TESTE.map((t) => {
                  const doTipo = estagios.filter((e) => e.tipo === t);
                  const vazio = !doTipo.length;
                  return (
                    <label key={t} className={classes('tipo', vazio && 'apagado', marcados.has(t) && !vazio && 'marcado')}>
                      <input
                        type="checkbox"
                        disabled={vazio || rodando}
                        checked={marcados.has(t) && !vazio}
                        onChange={() => {
                          const novo = new Set(marcados);
                          if (novo.has(t)) novo.delete(t);
                          else novo.add(t);
                          setMarcados(novo);
                        }}
                      />
                      <div>
                        <strong>{NOME_DO_TIPO[t]}</strong>
                        <small className="sutil cortado">
                          {vazio ? 'nenhum estágio deste tipo' : doTipo.flatMap((e) => e.suites.map((s) => s.nome)).join(' · ')}
                          {doTipo.some((e) => e.antes) ? ' · prepara o ambiente' : ''}
                        </small>
                      </div>
                    </label>
                  );
                })}
              </div>
              <div className="linha">
                {rodando ? (
                  <Botao tipo="perigo" icone="parar" onClick={() => api().cancelarTestes()}>
                    Cancelar
                  </Botao>
                ) : (
                  <Botao tipo="primario" icone="play" onClick={rodar}>
                    Rodar
                  </Botao>
                )}
              </div>
            </Cartao>
            {erro && (
              <div className="faixa faixa-vermelho">
                <Icone nome="x" />
                <div>
                  <strong>Não deu para rodar</strong>
                  <span>{erro}</span>
                </div>
              </div>
            )}
            {exibida ? <Execucao key={exibida.id} r={exibida} /> : <Vazio titulo="Nenhuma execução ainda">Escolha os tipos e clique em Rodar.</Vazio>}
          </div>
          <Cartao className="historico">
            <h2>Histórico</h2>
            <ul>
              {(execucoes ?? []).map((r) => (
                <li key={r.id}>
                  <button type="button" className={classes('item-historico', exibida?.id === r.id && 'ativo')} onClick={() => setSelecionada(r.id)}>
                    <span className={`ponto-grande tom-fundo-${TOM_DO_DESFECHO[r.desfecho]}`} />
                    <span className="cortado">
                      <strong>{nomeDosTipos(r.tipos)}</strong>
                      <small className="sutil">
                        {ha(r.inicio)} · {r.origem} · <span className="mono">{r.commit}</span>
                      </small>
                    </span>
                    <span className={`pequeno tom-texto-${TOM_DO_DESFECHO[r.desfecho]}`}>{ROTULO_DO_DESFECHO[r.desfecho]}</span>
                  </button>
                </li>
              ))}
              {!execucoes?.length && <li className="sutil">nenhuma execução registrada</li>}
            </ul>
          </Cartao>
        </div>
      )}
    </div>
  );
}

function Execucao({ r }: { r: RegistroDeTeste }) {
  const agora = useTique(500);
  const passos = r.estagios.flatMap(passosDoEstagio);
  const feitos = passos.filter((s) => s.situacao === 'ok' || s.situacao === 'aviso').length;
  const rodando = passos.filter((s) => s.situacao === 'rodando');
  const falha = passos.find((s) => s.situacao === 'falhou');
  const [escolhida, setEscolhida] = useState<string>();
  const [logCompleto, setLogCompleto] = useState<string>();
  const tom = TOM_DO_DESFECHO[r.desfecho];
  const fim = r.fim ? new Date(r.fim).getTime() : agora;

  // a suíte do visor: a escolhida, ou a que roda, ou a que falhou, ou a última com saída
  const chave = (e: EstagioExecutado, s: SuiteExecutada) => `${e.id}/${s.id}`;
  const todas = r.estagios.flatMap((e) => passosDoEstagio(e).map((s) => ({ e, s })));
  const noVisor = todas.find(({ e, s }) => chave(e, s) === escolhida) ?? todas.find(({ s }) => s.situacao === 'rodando') ?? todas.find(({ s }) => s === falha) ?? [...todas].reverse().find(({ s }) => s.saida.length);

  return (
    <>
      <Cartao destaque={tom} className="resumo-execucao">
        <div className="linha-entre">
          <div className="linha">
            <Pill tom={tom} pulsa={r.desfecho === 'executando'}>
              {r.desfecho === 'executando' ? 'testando' : ROTULO_DO_DESFECHO[r.desfecho]}
            </Pill>
            <strong>{nomeDosTipos(r.tipos)}</strong>
            <span className="sutil mono pequeno cortado">
              {r.branch} @ {r.commit} · {r.origem} · por {r.quem}
            </span>
          </div>
          <span className="mono">{duracao(fim - new Date(r.inicio).getTime())}</span>
        </div>
        <div className="linha">
          <Barra valor={feitos} total={passos.length} ativo={rodando.length} tom={tom} />
          <span className="mono pequeno">
            {feitos}/{passos.length}
          </span>
        </div>
        {r.mensagem && <p className={`tom-texto-${tom}`}>{r.mensagem}</p>}
        {r.avisos.length > 0 && (
          <ul className="avisos">
            {r.avisos.slice(0, 6).map((a) => (
              <li key={a} className="tom-texto-ambar">
                ! {a}
              </li>
            ))}
          </ul>
        )}
      </Cartao>

      <div className="esteira" style={{ gridTemplateColumns: `repeat(${r.estagios.length}, minmax(200px, 1fr))` }}>
        {r.estagios.map((e, i) => {
          const s = situacaoDoEstagio(e);
          return (
            <div key={e.id} className={classes('estagio', `borda-${TOM_DA_SITUACAO[s]}`, s === 'rodando' && 'estagio-ativo')}>
              <div className="linha-entre mono pequeno">
                <span className="sutil">
                  {i + 1} · {NOME_DO_TIPO[e.tipo]}
                </span>
                {e.paralelo && (
                  <span className="sutil" title="as suítes rodam juntas">
                    <Icone nome="paralelo" tamanho={12} /> paralelo
                  </span>
                )}
              </div>
              <div className="linha">
                <Marcador situacao={s} />
                <h3>{e.nome}</h3>
              </div>
              <ul className="suites">
                {passosDoEstagio(e).map((x) => {
                  const ambiente = x === e.preparo || x === e.encerramento;
                  const tempo = x.situacao === 'rodando' && x.inicio ? agora - x.inicio : x.duracaoMs;
                  return (
                    <li key={x.id}>
                      <button
                        type="button"
                        className={classes('suite', ambiente && 'suite-ambiente', noVisor?.s === x && 'ativo')}
                        onClick={() => setEscolhida(chave(e, x))}
                        title={x.comando}
                      >
                        <Marcador situacao={x.situacao} tamanho="pequeno" />
                        <span className="cortado">
                          {x.nome}
                          <small className={classes('cortado', x.situacao === 'falhou' ? 'tom-texto-vermelho' : 'sutil')}>
                            {x.situacao === 'pendente' ? 'na fila' : x.situacao === 'pulado' ? 'pulada' : (x.detalhe ?? x.comando)}
                          </small>
                        </span>
                        <span className="mono pequeno sutil">{x.situacao !== 'pendente' && x.situacao !== 'pulado' ? duracaoCurta(tempo) : ''}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      <Cartao className="console">
        <div className="linha-entre">
          <div className="linha encolhe">
            <h2>Saída</h2>
            {noVisor && (
              <span className="mono pequeno sutil cortado" title={noVisor.s.comando}>
                {noVisor.e.nome} › {noVisor.s.nome} · $ {noVisor.s.comando}
              </span>
            )}
          </div>
          <div className="linha fixo">
            <Botao icone="terminal" onClick={async () => setLogCompleto(logCompleto === undefined ? await api().lerArquivo(r.log) : undefined)}>
              {logCompleto === undefined ? 'Log completo' : 'Só a suíte'}
            </Botao>
            <Botao icone="pasta" onClick={() => api().abrirNoSistema(r.log)}>
              Abrir arquivo
            </Botao>
          </div>
        </div>
        <VisorDeSaida linhas={logCompleto !== undefined ? logCompleto.split('\n') : (noVisor?.s.saida ?? [])} />
      </Cartao>
    </>
  );
}

function VisorDeSaida({ linhas }: { linhas: string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [linhas]);
  return (
    <div ref={ref} className="console-linhas mono">
      {!linhas.length && <div className="sutil">sem saída</div>}
      {linhas.map((l, i) => (
        <div key={i} className={classes('console-linha', /\b(falhou|erro|error|fail)/i.test(l) && 'nivel-erro', /\b(warn(ing)?|aviso)\b/i.test(l) && 'nivel-aviso')}>
          <span className="texto">{l || ' '}</span>
        </div>
      ))}
    </div>
  );
}
