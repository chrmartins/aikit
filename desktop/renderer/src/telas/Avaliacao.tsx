import { useEffect, useRef, useState } from 'react';
import { api, classes, duracao, ha, usd, usePolling } from '../apoio.ts';
import { Botao, Cartao, Icone, Vazio } from '../componentes.tsx';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const seta = (antes: number, depois: number, melhorQuandoMaior: boolean) =>
  depois === antes ? 'sutil' : (depois > antes) === melhorQuandoMaior ? 'tom-texto-verde' : 'tom-texto-vermelho';

/**
 * Avaliação do próprio aikit: roda cenários de referência (com testes de aceite
 * escondidos do agente) e compara cada rodada com a anterior.
 */
export function Avaliacao() {
  const [versao, setVersao] = useState(0);
  const info = usePolling(() => api().avaliacao(), 5000, [versao]);
  const [marcados, setMarcados] = useState<Set<string>>();
  const [repeticoes, setRepeticoes] = useState(1);
  const [rodando, setRodando] = useState(false);
  const [linhas, setLinhas] = useState<string[]>([]);
  const [erro, setErro] = useState<string>();
  const [aberto, setAberto] = useState<string>();
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => api().aoAvaliar((linha) => setLinhas((l) => [...l, linha].slice(-300))), []);
  useEffect(() => fim.current?.scrollIntoView({ block: 'end' }), [linhas]);

  if (!info) return <div className="carregando">carregando…</div>;
  const escolhidos = marcados ?? new Set(info.cenarios.map((c) => c.id));

  const avaliar = async () => {
    const quantos = escolhidos.size * repeticoes;
    if (!info.falso && !window.confirm(`Isto roda ${quantos} loop(s) de verdade com o ${info.agente} e gasta tokens. Continuar?`)) return;
    setRodando(true);
    setLinhas([]);
    setErro(undefined);
    const r = await api().avaliar([...escolhidos], repeticoes);
    setRodando(false);
    setVersao((v) => v + 1);
    if (!r.ok) setErro(r.erro);
  };

  return (
    <div className="pilha">
      <div className="cabecalho-pagina">
        <div>
          <h1>Avaliação do aikit</h1>
          <p className="sutil">
            Cenários de referência rodam do começo ao fim numa pasta temporária. Os testes de aceite ficam escondidos do agente e só entram no fim. Cada
            relatório guarda a versão dos prompts, para ver se uma mudança melhorou ou piorou.
          </p>
        </div>
      </div>

      <Cartao className="rodar-avaliacao">
        <div className="linha-entre alinhar-topo">
          <div className="pilha-pequena">
            <strong>Cenários</strong>
            <div className="tipos">
              {info.cenarios.map((c) => (
                <label key={c.id} className={classes('tipo', escolhidos.has(c.id) && 'marcado')} title={c.descricao}>
                  <input
                    type="checkbox"
                    disabled={rodando}
                    checked={escolhidos.has(c.id)}
                    onChange={() => {
                      const novo = new Set(escolhidos);
                      if (novo.has(c.id)) novo.delete(c.id);
                      else novo.add(c.id);
                      setMarcados(novo);
                    }}
                  />
                  <div>
                    <strong>{c.titulo}</strong>
                    <small className="sutil cortado">
                      {c.fonte === 'projeto' ? 'do projeto · ' : ''}
                      {c.aceite.length} aceite(s){c.orcamento?.custo ? ` · até ${usd(c.orcamento.custo)}` : ''}
                    </small>
                  </div>
                </label>
              ))}
            </div>
          </div>
          <div className="pilha-pequena">
            <label className="alternador">
              repetições
              <input type="number" min={1} max={10} value={repeticoes} disabled={rodando} onChange={(e) => setRepeticoes(Math.max(1, Number(e.target.value) || 1))} className="numero-curto" />
            </label>
            <Botao tipo="primario" icone="play" desativado={rodando || !escolhidos.size} onClick={avaliar}>
              {rodando ? 'Avaliando…' : 'Avaliar'}
            </Botao>
            <small className={info.falso ? 'sutil' : 'tom-texto-ambar'}>{info.falso ? 'agente falso: não gasta nada' : `${info.agente}: gasta tokens`}</small>
          </div>
        </div>
      </Cartao>

      {erro && (
        <div className="faixa faixa-vermelho">
          <Icone nome="x" />
          <div>
            <strong>A avaliação não terminou</strong>
            <span>{erro}</span>
          </div>
        </div>
      )}

      {(rodando || linhas.length > 0) && (
        <Cartao className="console">
          <div className="linha">
            <h2>Execução</h2>
            {rodando && <span className="pill tom-ciano pulsa">rodando os cenários</span>}
          </div>
          <div className="console-linhas mono curto">
            {linhas.map((l, i) => (
              <div key={i} className={classes('console-linha', /✔/.test(l) && 'nivel-ok', /✖/.test(l) && 'nivel-erro')}>
                <span className="texto">{l}</span>
              </div>
            ))}
            <div ref={fim} />
          </div>
        </Cartao>
      )}

      <Cartao>
        <h2>Relatórios</h2>
        {!info.relatorios.length ? (
          <Vazio titulo="Nenhuma avaliação ainda">Escolha os cenários e clique em Avaliar. Comece pela Fumaça: é rápida e confere se o loop inteiro anda.</Vazio>
        ) : (
          <ul className="relatorios">
            {info.relatorios.map((r) => {
              const sucessos = r.resultados.filter((x) => x.sucesso).length;
              const tom = sucessos === r.resultados.length ? 'verde' : sucessos ? 'ambar' : 'vermelho';
              return (
                <li key={r.id}>
                  <button type="button" className={classes('item-historico', aberto === r.id && 'ativo')} onClick={() => setAberto(aberto === r.id ? undefined : r.id)}>
                    <span className={`ponto-grande tom-fundo-${tom}`} />
                    <span className="cortado">
                      <strong>
                        {sucessos}/{r.resultados.length} com sucesso · {r.modelo ? `${r.agente} · ${r.modelo}` : r.agente}
                      </strong>
                      <small className="sutil">
                        {ha(r.inicio)} · aikit {r.aikit} · prompts <span className="mono">{r.prompts}</span>
                        {r.comparacao && !r.comparacao.promptsIguais ? ' · prompts mudaram desde a anterior' : ''}
                      </small>
                    </span>
                    <span className="pequeno sutil">{usd(r.resultados.reduce((s, x) => s + x.custo, 0))}</span>
                  </button>
                  {aberto === r.id && (
                    <div className="detalhe-relatorio">
                      <table className="tabela">
                        <thead>
                          <tr>
                            <th>cenário</th>
                            <th>sucesso</th>
                            <th>custo médio</th>
                            <th>tempo médio</th>
                            <th>sessões</th>
                            <th>recuperações</th>
                            <th>correções</th>
                          </tr>
                        </thead>
                        <tbody>
                          {r.resumo.map((s) => {
                            const c = r.comparacao?.itens.find((x) => x.cenario === s.cenario);
                            return (
                              <tr key={s.cenario}>
                                <td>{s.titulo}</td>
                                <td className="mono">
                                  {s.sucessos}/{s.execucoes}
                                  {c && <span className={seta(c.taxaDeSucesso[0], c.taxaDeSucesso[1], true)}> ({pct(c.taxaDeSucesso[0])}→{pct(c.taxaDeSucesso[1])})</span>}
                                </td>
                                <td className="mono">
                                  {usd(s.custoMedio)}
                                  {c && <span className={seta(c.custoMedio[0], c.custoMedio[1], false)}> ({usd(c.custoMedio[0])})</span>}
                                </td>
                                <td className="mono">{duracao(s.duracaoMedia)}</td>
                                <td className="mono">{s.sessoesMedias.toFixed(1)}</td>
                                <td className="mono">{s.recuperacoesMedias.toFixed(1)}</td>
                                <td className="mono">{s.correcoesMedias.toFixed(1)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      {r.resultados
                        .filter((x) => !x.sucesso)
                        .map((x) => (
                          <p key={`${x.cenario}-${x.repeticao}`} className="pequeno tom-texto-vermelho">
                            {x.titulo} #{x.repeticao}: {x.erro ?? x.motivo ?? x.status}
                            {x.aceite.filter((a) => !a.ok).map((a) => ` · aceite "${a.rotulo}" falhou`)}
                          </p>
                        ))}
                      <button type="button" className="link pequeno" onClick={() => api().abrirNoSistema(`.aikit/avaliacoes/${r.id}.md`)}>
                        abrir o relatório em markdown
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
