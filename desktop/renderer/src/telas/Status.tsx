import { useState } from 'react';
import type { IdAgente } from '../../../../core/src/agentes/agentes.js';
import type { InfoDoProjeto, InfoDosAgentes } from '../../../src/api.ts';
import { api, usePolling } from '../apoio.ts';
import { Botao, Cartao, Icone } from '../componentes.tsx';
import { type Escolha, escolhaPadrao, SeletorDeAgente } from '../SeletorDeAgente.tsx';

export function Status() {
  const [versao, setVersao] = useState(0);
  const [mensagem, setMensagem] = useState<string>();
  const checagens = usePolling(() => api().status(), 5000, [versao]);
  const projeto = usePolling(() => api().projeto(), 5000, [versao]);
  const info = usePolling(() => api().agentes(), 60_000, [versao]);
  const [escolha, setEscolha] = useState<Escolha>();
  const [salvo, setSalvo] = useState<string>();
  return (
    <div className="pilha estreita">
      <div className="cabecalho-pagina">
        <div>
          <h1>Status</h1>
          <p className="sutil">Ferramentas, repositório e configuração que o aikit usa neste projeto.</p>
        </div>
        <Botao icone="loop" onClick={() => setVersao((v) => v + 1)}>
          Conferir de novo
        </Botao>
      </div>
      {info && (
        <Cartao>
          <h2>Agente de IA desta máquina</h2>
          <p className="sutil">
            Os loops novos usam este agente e este modelo. Cada loop guarda os seus e pode trocar no painel do loop. Fica em {info.arquivo}.
          </p>
          <SeletorDeAgente info={info} valor={escolha ?? escolhaPadrao(info)} aoMudar={(e) => (setEscolha(e), setSalvo(undefined))} />
          <div className="linha">
            <Botao
              tipo="primario"
              icone="check"
              desativado={!escolha}
              onClick={async () => {
                if (!escolha) return;
                const r = await api().preferir(escolha.agente, escolha.modelo);
                setSalvo(r.ok ? 'preferência salva' : r.erro);
                setEscolha(undefined);
                setVersao((v) => v + 1);
              }}
            >
              Salvar preferência
            </Botao>
            {salvo && <span className="sutil">{salvo}</span>}
          </div>
        </Cartao>
      )}
      {info && projeto && <GastoEmReais info={info} projeto={projeto} aoSalvar={() => setVersao((v) => v + 1)} />}
      <Cartao>
        <ul className="checagens">
          {(checagens ?? []).map((c) => (
            <li key={c.nome}>
              <span className={c.ok ? 'tom-texto-verde' : c.aviso ? 'tom-texto-ambar' : 'tom-texto-vermelho'}>
                <Icone nome={c.ok ? 'check' : c.aviso ? 'aviso' : 'x'} />
              </span>
              <strong className="mono">{c.nome}</strong>
              <span className="sutil mono cortado">{c.detalhe}</span>
            </li>
          ))}
        </ul>
      </Cartao>
      {projeto && !projeto.temConfig && (
        <Cartao>
          <h2>Configurar a esteira de testes</h2>
          <p className="sutil">
            Cria .aikit/config.json com a esteira de testes detectada no projeto (npm, pnpm, Maven, Gradle, pytest, Go, Cargo, .NET; também em
            subpastas, como backend e frontend). Sem nada reconhecido, cria um exemplo para você ajustar.
          </p>
          <div className="linha">
            <Botao
              tipo="primario"
              icone="mais"
              onClick={async () => {
                const r = await api().criarConfigExemplo();
                setMensagem(r.ok ? r.valor : r.erro);
                setVersao((v) => v + 1);
              }}
            >
              Detectar os testes do projeto
            </Botao>
            {mensagem && <span className="sutil">{mensagem}</span>}
          </div>
        </Cartao>
      )}
    </div>
  );
}

/**
 * O gasto em reais: a cotação do dólar e o preço do token dos agentes que só informam tokens,
 * com a explicação de como dinheiro, crédito e token se relacionam.
 */
function GastoEmReais({ info, projeto, aoSalvar }: { info: InfoDosAgentes; projeto: InfoDoProjeto; aoSalvar: () => void }) {
  const semCusto = info.agentes.filter((a) => !a.informaCusto);
  const [cotacao, setCotacao] = useState<string>();
  const [valores, setValores] = useState<Partial<Record<IdAgente, string>>>({});
  const [mensagem, setMensagem] = useState<string>();
  const ref = projeto.referenciaDosValores;
  const cot = Number((cotacao ?? String(projeto.cotacao ?? '')).replace(',', '.')) || 0;
  const precoDe = (id: IdAgente) => Number((valores[id] ?? String(projeto.precos[id] ?? '')).replace(',', '.')) || 0;
  const exemplo = semCusto.find((a) => precoDe(a.id));
  const precoEx = exemplo ? precoDe(exemplo.id) : 3;
  const dolaresEx = (2_000_000 * precoEx) / 1_000_000;
  const salvar = async (acao: () => Promise<{ ok: boolean; erro?: string }>, ok: string) => {
    const r = await acao();
    setMensagem(r.ok ? ok : r.erro);
    aoSalvar();
  };
  return (
    <Cartao>
      <h2>Gasto em reais</h2>
      <p className="sutil">
        O aikit mostra o gasto na unidade que o agente informa e, ao lado, uma estimativa em reais. Valores já preenchidos com a referência de {ref.data}:
        altere quando mudarem. Ficam em {info.arquivo}.
      </p>

      <div className="explicacao-gasto">
        <strong>Como dinheiro, crédito e token se relacionam</strong>
        <ul>
          <li>
            <strong>Token</strong> é a unidade de texto que o modelo lê e escreve. O Codex e o Copilot informam quantos tokens cada sessão gastou.
          </li>
          <li>
            <strong>Crédito</strong> (AI Credit do Copilot) vale <strong>US$ 0,01</strong>. Cada modelo tem um preço por 1 milhão de tokens, cobrado em
            créditos: US$ 3,00 por 1 milhão = 300 créditos por 1 milhão.
          </li>
          <li>
            <strong>Dinheiro</strong>: dólares × cotação = reais. O Claude Code já informa o custo em dólares, e só a cotação entra na conta.
          </li>
          <li>
            O preço real separa entrada e saída (no Claude Sonnet 5.5: US$ 2,00 de entrada e US$ 10,00 de saída por 1 milhão). O aikit soma os dois, então
            o campo abaixo é uma média. US$ 3,00 supõe cerca de 12% de saída.
          </li>
        </ul>
        <p className="mono pequeno">
          Exemplo: 2.000.000 tokens × US$ {precoEx.toFixed(2).replace('.', ',')} por 1 milhão = {Math.round(dolaresEx * 100)} créditos = US${' '}
          {dolaresEx.toFixed(2).replace('.', ',')}
          {cot ? ` = R$ ${(dolaresEx * cot).toFixed(2).replace('.', ',')} (dólar a R$ ${cot.toFixed(2).replace('.', ',')})` : ''}
        </p>
      </div>

      <div className="linha">
        <label className="linha" htmlFor="cotacao">
          <strong>Cotação do dólar</strong>
          <span className="sutil">R$ por US$ 1</span>
        </label>
        <input id="cotacao" type="number" min="0" step="0.01" value={cotacao ?? String(projeto.cotacao ?? '')} onChange={(e) => setCotacao(e.target.value)} />
        <Botao
          icone="check"
          desativado={cotacao === undefined}
          onClick={() => salvar(() => api().definirCotacao(Number((cotacao ?? '0').replace(',', '.')) || 0), 'cotação salva').then(() => setCotacao(undefined))}
        >
          Salvar
        </Botao>
        <span className="sutil pequeno">referência: R$ {ref.cotacao.toFixed(2).replace('.', ',')} em {ref.data} · 0 mostra só em dólares</span>
      </div>

      {semCusto.map((a) => (
        <div key={a.id} className="linha">
          <label className="linha" htmlFor={`preco-${a.id}`}>
            <strong>Preço do token · {a.nome}</strong>
            <span className="sutil">US$ por 1 milhão de tokens</span>
          </label>
          <input
            id={`preco-${a.id}`}
            type="number"
            min="0"
            step="0.01"
            placeholder="sem preço"
            value={valores[a.id] ?? (projeto.precos[a.id] ? String(projeto.precos[a.id]) : '')}
            onChange={(e) => setValores((v) => ({ ...v, [a.id]: e.target.value }))}
          />
          <Botao
            icone="check"
            desativado={valores[a.id] === undefined}
            onClick={() =>
              salvar(() => api().definirPrecoDoToken(a.id, Number((valores[a.id] || '0').replace(',', '.')) || 0), `preço do ${a.nome} salvo`).then(() =>
                setValores((v) => ({ ...v, [a.id]: undefined })),
              )
            }
          >
            Salvar
          </Botao>
          <span className="sutil pequeno">
            {precoDe(a.id) ? `= ${Math.round(precoDe(a.id) * 100)} créditos por 1 milhão` : 'sem preço: só tokens'}
            {ref.precos[a.id] ? ` · referência: US$ ${ref.precos[a.id]!.toFixed(2).replace('.', ',')} em ${ref.data}` : ''}
          </span>
        </div>
      ))}
      {mensagem && <span className="sutil">{mensagem}</span>}
    </Cartao>
  );
}
