import { useEffect, useRef, useState } from 'react';
import { api, classes, usePolling } from '../apoio.ts';
import { Botao, Cartao, Icone, Vazio } from '../componentes.tsx';

/** A memória do projeto: as skills ("como fazemos aqui") e os aprendizados dos loops. */
export function Memoria() {
  const [versao, setVersao] = useState(0);
  const memoria = usePolling(() => api().memoria(), 3000, [versao]);
  const info = usePolling(() => api().agentes(), 60_000);
  const [rodando, setRodando] = useState<'gerar' | 'consolidar'>();
  const [linhas, setLinhas] = useState<string[]>([]);
  const [erro, setErro] = useState<string>();
  const [aberto, setAberto] = useState<string>();
  const fim = useRef<HTMLDivElement>(null);

  useEffect(() => api().aoMemoria((linha) => setLinhas((l) => [...l, linha].slice(-200))), []);
  useEffect(() => fim.current?.scrollIntoView({ block: 'end' }), [linhas]);

  const agente = info?.agentes.find((a) => a.id === info.padrao)?.nome ?? 'agente';
  const rodar = async (acao: 'gerar' | 'consolidar') => {
    setRodando(acao);
    setLinhas([]);
    setErro(undefined);
    const r = await api().rodarMemoria(acao);
    setRodando(undefined);
    setVersao((v) => v + 1);
    if (!r.ok) setErro(r.erro);
  };

  if (!memoria) return <div className="carregando">carregando…</div>;
  const totalDeAprendizados = memoria.aprendizados.reduce((s, a) => s + a.linhas.length, 0);
  return (
    <div className="pilha">
      <div className="cabecalho-pagina">
        <div>
          <h1>Memória do projeto</h1>
          <p className="sutil">
            Cada sessão de um agente começa sem memória. As <strong>skills</strong> ensinam "como fazemos aqui" a qualquer agente, e os{' '}
            <strong>aprendizados</strong> guardam o que as sessões dos loops descobriram.
          </p>
        </div>
        <div className="acoes">
          <Botao icone="loop" desativado={!!rodando || !totalDeAprendizados} onClick={() => rodar('consolidar')} titulo="Transforma os aprendizados dos loops em skills">
            Consolidar aprendizados
          </Botao>
          <Botao tipo="primario" icone="mais" desativado={!!rodando} onClick={() => rodar('gerar')} titulo="O agente estuda o código e escreve as skills">
            Gerar skills do código
          </Botao>
        </div>
      </div>

      {memoria.contexto.vazio && !rodando && (
        <div className="faixa faixa-ambar">
          <Icone nome="aviso" />
          <div>
            <strong>Este projeto não tem contexto para os agentes</strong>
            <span>
              Sem README, AGENTS.md ou skills, cada sessão adivinha a estrutura pelo código. "Gerar skills do código" escreve as skills em{' '}
              <code>{memoria.pasta}</code> e um AGENTS.md para você revisar.
            </span>
          </div>
        </div>
      )}

      {erro && (
        <div className="faixa faixa-vermelho">
          <Icone nome="x" />
          <div>
            <strong>Não deu certo</strong>
            <span>{erro}</span>
          </div>
        </div>
      )}

      {(rodando || linhas.length > 0) && (
        <Cartao className="console">
          <div className="linha">
            <h2>{rodando === 'consolidar' || (!rodando && linhas[0]?.includes('consolidando')) ? 'Consolidação' : 'Geração das skills'}</h2>
            {rodando && <span className="pill tom-ciano pulsa">o {agente} está trabalhando</span>}
          </div>
          <div className="console-linhas mono curto">
            {linhas.map((l, i) => (
              <div key={i} className={classes('console-linha', l.startsWith('+') && 'nivel-ok', l.startsWith('!') && 'nivel-aviso')}>
                <span className="texto">{l}</span>
              </div>
            ))}
            <div ref={fim} />
          </div>
          {!rodando && <small className="sutil">As skills (e o AGENTS.md, se foi criado) ficaram sem commit: revise e versione quando estiverem bons.</small>}
        </Cartao>
      )}

      <div className="duas-colunas">
        <Cartao>
          <div className="linha-entre">
            <h2>Skills</h2>
            <span className="sutil pequeno mono">{memoria.pasta}/</span>
          </div>
          {!memoria.skills.length ? (
            <Vazio titulo="Nenhuma skill ainda">Clique em "Gerar skills do código": o agente estuda o projeto e escreve de 3 a 8 guias de convenções.</Vazio>
          ) : (
            <ul className="skills">
              {memoria.skills.map((s) => (
                <li key={s.arquivo}>
                  <button type="button" className={classes('skill', aberto === s.arquivo && 'ativo')} onClick={() => setAberto(aberto === s.arquivo ? undefined : s.arquivo)}>
                    <span className={s.problemas.length ? 'tom-texto-ambar' : 'tom-texto-verde'}>
                      <Icone nome={s.problemas.length ? 'aviso' : 'check'} />
                    </span>
                    <span className="cortado">
                      <strong className="mono">{s.nome}</strong>
                      <small className={s.problemas.length ? 'tom-texto-ambar' : 'sutil'}>{s.problemas.length ? s.problemas.join('; ') : s.descricao}</small>
                    </span>
                  </button>
                  {aberto === s.arquivo && <ConteudoDaSkill arquivo={s.arquivo} />}
                </li>
              ))}
            </ul>
          )}
        </Cartao>
        <Cartao>
          <div className="linha-entre">
            <h2>Aprendizados dos loops</h2>
            <span className="sutil pequeno">{totalDeAprendizados} no total</span>
          </div>
          {!memoria.aprendizados.length ? (
            <p className="sutil">Nenhum ainda. Os loops anotam o que descobrem (armadilhas, comandos, convenções) e cada recuperação que resolveu.</p>
          ) : (
            memoria.aprendizados.map((a) => (
              <div key={a.loop} className="aprendizados">
                <div className="linha-entre">
                  <strong className="mono">{a.loop}</strong>
                  <button type="button" className="link pequeno" onClick={() => api().abrirNoSistema(a.arquivo)}>
                    abrir arquivo
                  </button>
                </div>
                <ul>
                  {a.linhas.slice(-6).map((l, i) => (
                    <li key={i} className="pequeno">
                      {l.replace(/^\s*[-*]\s*/, '')}
                    </li>
                  ))}
                </ul>
                {a.linhas.length > 6 && <small className="sutil">e mais {a.linhas.length - 6} no arquivo</small>}
              </div>
            ))
          )}
        </Cartao>
      </div>
    </div>
  );
}

function ConteudoDaSkill({ arquivo }: { arquivo: string }) {
  const texto = usePolling(() => api().lerArquivo(arquivo), 5000, [arquivo]);
  return (
    <div className="conteudo-skill">
      <pre className="mono">{texto ?? '…'}</pre>
      <button type="button" className="link pequeno" onClick={() => api().abrirNoSistema(arquivo)}>
        abrir no editor
      </button>
    </div>
  );
}
