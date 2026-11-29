import { useState } from 'react';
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
