import { useEffect, useRef, useState } from 'react';
import type { Ir } from '../App.tsx';
import { api, classes, usePolling } from '../apoio.ts';
import { CamposDeOrcamento, lerOrcamento, textoVazio } from '../CamposDeOrcamento.tsx';
import { type Escolha, escolhaPadrao, SeletorDeAgente } from '../SeletorDeAgente.tsx';
import { Botao, Cartao, Icone } from '../componentes.tsx';

type Origem = 'objetivo' | 'specs';

const kebab = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '');

/** Ao sair do campo: sem hífen no fim. Enquanto digita, o hífen do fim fica (é o começo da próxima palavra). */
const semHifenNoFim = (t: string) => t.replace(/-+$/, '');

export function NovoLoop({ ir }: { ir: Ir }) {
  const [origem, setOrigem] = useState<Origem>('objetivo');
  const [nome, setNome] = useState('');
  const [objetivo, setObjetivo] = useState('');
  const info = usePolling(() => api().agentes(), 60_000);
  const [escolha, setEscolha] = useState<Escolha>();
  const agente = escolha ?? (info ? escolhaPadrao(info) : undefined);
  const [revisar, setRevisar] = useState(true);
  const [branchPropria, setBranchPropria] = useState(true);
  const [exigirTestes, setExigirTestes] = useState(false);
  const [aprovarFases, setAprovarFases] = useState(true);
  const garantias = { revisar, branchPropria, exigirTestes, aprovarFases };
  const [orcamento, setOrcamento] = useState(textoVazio());
  const [pasta, setPasta] = useState('');
  const [erro, setErro] = useState<string>();
  const [planejando, setPlanejando] = useState(false);
  const [linhas, setLinhas] = useState<string[]>([]);
  const fimDasLinhas = useRef<HTMLDivElement>(null);

  useEffect(() => api().aoPlanejar((linha) => setLinhas((l) => [...l, linha].slice(-200))), []);
  useEffect(() => fimDasLinhas.current?.scrollIntoView({ block: 'end' }), [linhas]);

  const nomeValido = /^[a-z0-9]+(-[a-z0-9]+)*$/.test(nome);
  const pronto = nomeValido && !!agente && (origem === 'objetivo' ? objetivo.trim().length > 10 : !!pasta);

  const criar = async () => {
    setErro(undefined);
    if (!agente) return;
    const limites = lerOrcamento(orcamento);
    if (limites.erro || !limites.valor) return setErro(limites.erro);
    const comOrcamento = Object.values(limites.valor).some((v) => v);
    const salvarOrcamento = async () => {
      if (!comOrcamento) return true;
      const r = await api().definirOrcamento(nome, limites.valor!);
      if (!r.ok) setErro(`o loop foi criado, mas o orçamento não: ${r.erro}`);
      return r.ok;
    };
    if (origem === 'specs') {
      const r = await api().criarDeSpecs(nome, pasta, agente.agente, agente.modelo, garantias);
      if (!r.ok) return setErro(r.erro);
      if (!(await salvarOrcamento())) return;
      return ir({ tela: 'loop', nome });
    }
    setPlanejando(true);
    setLinhas([]);
    const r = await api().planejar(nome, objetivo, agente.agente, agente.modelo, garantias);
    setPlanejando(false);
    if (!r.ok) return setErro(r.erro);
    if (!(await salvarOrcamento())) return;
    ir({ tela: 'loop', nome });
  };

  return (
    <div className="pilha estreita">
      <div className="cabecalho-pagina">
        <div>
          <h1>Novo loop</h1>
          <p className="sutil">Um loop entrega um objetivo grande em etapas, sem participação humana, com verificação e commit em cada etapa.</p>
        </div>
      </div>

      <div className="escolha-origem">
        <button type="button" className={classes('opcao', origem === 'objetivo' && 'ativa')} onClick={() => setOrigem('objetivo')} disabled={planejando}>
          <strong>A partir de um objetivo</strong>
          <span className="sutil">O agente lê o repositório e propõe as fases e as etapas. Você revisa e aprova antes de iniciar.</span>
        </button>
        <button type="button" className={classes('opcao', origem === 'specs' && 'ativa')} onClick={() => setOrigem('specs')} disabled={planejando}>
          <strong>A partir de specs prontas</strong>
          <span className="sutil">Uma pasta com arquivos .md: cada arquivo é uma etapa; subpastas viram fases. O loop já nasce aprovado.</span>
        </button>
      </div>

      <Cartao className="formulario">
        <label>
          <span>Nome do loop</span>
          <input
            className="mono"
            placeholder="app-financas"
            value={nome}
            onChange={(e) => setNome(kebab(e.target.value))}
            onBlur={() => setNome((n) => semHifenNoFim(n))}
            disabled={planejando}
          />
          <small className={nome && !nomeValido ? 'tom-texto-vermelho' : 'sutil'}>kebab-case: vira a pasta .aikit/loops/{nome || '<nome>'}</small>
        </label>

        {origem === 'objetivo' ? (
          <>
            <label>
              <span>Objetivo</span>
              <textarea
                rows={10}
                placeholder={'Descreva o que o loop deve entregar: stack, arquitetura, telas, regras e o que fica de fora.\n\nEx.: backend Spring Boot com DDD (contextos identidade e usuário) e frontend React com Vite…'}
                value={objetivo}
                onChange={(e) => setObjetivo(e.target.value)}
                disabled={planejando}
              />
            </label>
          </>
        ) : (
          <label>
            <span>Pasta das specs</span>
            <div className="linha">
              <input className="mono" readOnly value={pasta} placeholder="nenhuma pasta escolhida" />
              <Botao icone="pasta" onClick={async () => setPasta((await api().escolherPasta()) ?? pasta)}>
                Escolher
              </Botao>
            </div>
            <small className="sutil">Com uma esteira de testes configurada, cada etapa é verificada pelos testes unitários e funcionais.</small>
          </label>
        )}

        {info && agente && <SeletorDeAgente info={info} valor={agente} aoMudar={setEscolha} desativado={planejando} />}

        {agente && (
          <fieldset className="garantias" disabled={planejando}>
            <legend>Orçamento</legend>
            <small className="sutil">Ao atingir um limite, nenhuma sessão nova começa e o loop pausa. Vazio = sem limite.</small>
            <CamposDeOrcamento agente={agente.agente} valor={orcamento} aoMudar={setOrcamento} desativado={planejando} />
          </fieldset>
        )}

        <fieldset className="garantias" disabled={planejando}>
          <legend>Garantias</legend>
          <label className="alternador">
            <input type="checkbox" checked={branchPropria} onChange={(e) => setBranchPropria(e.target.checked)} />
            <span>
              <strong>Branch própria</strong> <small className="sutil">os commits vão para aikit/{nome || '<nome>'}, não para a branch atual</small>
            </span>
          </label>
          <label className="alternador">
            <input type="checkbox" checked={revisar} onChange={(e) => setRevisar(e.target.checked)} />
            <span>
              <strong>Revisão independente</strong> <small className="sutil">uma sessão nova confere a entrega contra a spec (uma sessão a mais por etapa)</small>
            </span>
          </label>
          <label className="alternador">
            <input type="checkbox" checked={exigirTestes} onChange={(e) => setExigirTestes(e.target.checked)} />
            <span>
              <strong>Exigir testes</strong> <small className="sutil">sem teste novo ou alterado, a etapa falha (desligado: só avisa)</small>
            </span>
          </label>
          <label className="alternador">
            <input type="checkbox" checked={aprovarFases} onChange={(e) => setAprovarFases(e.target.checked)} />
            <span>
              <strong>Aprovar ao fim de cada fase</strong> <small className="sutil">o loop para no fim de cada fase para você revisar, aprovar ou pedir ajustes</small>
            </span>
          </label>
          <small className="sutil">Sempre ligados: critérios de aceite na spec, conferência da entrega (diff, testes que somem ou são desativados) e checagem de segredos nos commits.</small>
        </fieldset>

        {erro && (
          <div className="faixa faixa-vermelho">
            <Icone nome="x" />
            <div>
              <strong>Não deu para criar o loop</strong>
              <span>{erro}</span>
            </div>
          </div>
        )}

        <div className="linha fim">
          <Botao onClick={() => ir({ tela: 'loops' })} desativado={planejando}>
            Cancelar
          </Botao>
          <Botao tipo="primario" icone={origem === 'objetivo' ? 'play' : 'mais'} desativado={!pronto || planejando} onClick={criar}>
            {planejando ? 'Planejando…' : origem === 'objetivo' ? `Planejar com o ${info?.agentes.find((a) => a.id === agente?.agente)?.nome ?? 'agente'}` : 'Criar loop'}
          </Botao>
        </div>
      </Cartao>

      {(planejando || linhas.length > 0) && (
        <Cartao className="console">
          <div className="linha">
            <h2>Planejamento</h2>
            {planejando && <span className="pill tom-ciano pulsa">o agente está lendo o repositório (só leitura)</span>}
          </div>
          <div className="console-linhas mono curto">
            {linhas.map((l, i) => (
              <div key={i} className="console-linha">
                <span className="texto">{l}</span>
              </div>
            ))}
            <div ref={fimDasLinhas} />
          </div>
        </Cartao>
      )}
    </div>
  );
}
