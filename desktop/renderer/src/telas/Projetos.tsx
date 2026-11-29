import { useState } from 'react';
import type { Ir } from '../App.tsx';
import { api, classes, ha, usePolling } from '../apoio.ts';
import { Botao, Cartao, Icone, Vazio } from '../componentes.tsx';

/** Escolher em que projeto trabalhar: abrir uma pasta pelo explorador ou um dos recentes. */
export function Projetos({ ir, aoTrocar }: { ir: Ir; aoTrocar: () => void }) {
  const [versao, setVersao] = useState(0);
  const recentes = usePolling(() => api().projetosRecentes(), 5000, [versao]);
  const [erro, setErro] = useState<string>();

  const depoisDeTrocar = () => {
    aoTrocar();
    ir({ tela: 'loops' });
  };

  const abrirPasta = async () => {
    setErro(undefined);
    const r = await api().escolherProjeto();
    if (!r.ok) return setErro(r.erro);
    if (r.valor) depoisDeTrocar();
  };

  const abrirRecente = async (raiz: string) => {
    setErro(undefined);
    const r = await api().trocarProjeto(raiz);
    if (!r.ok) return setErro(r.erro);
    depoisDeTrocar();
  };

  return (
    <div className="pilha estreita">
      <div className="cabecalho-pagina">
        <div>
          <h1>Projetos</h1>
          <p className="sutil">
            Escolha a pasta do projeto em que o aikit vai trabalhar: um projeto que já existe (para melhorar) ou uma pasta nova (para criar do zero). Os
            loops, a esteira e a memória ficam em <code>.aikit/</code> dentro do projeto.
          </p>
        </div>
        <Botao tipo="primario" icone="pasta" onClick={abrirPasta}>
          Abrir pasta…
        </Botao>
      </div>

      {erro && (
        <div className="faixa faixa-vermelho">
          <Icone nome="x" />
          <div>
            <strong>Não deu para abrir o projeto</strong>
            <span>{erro}</span>
          </div>
        </div>
      )}

      <Cartao>
        <h2>Recentes</h2>
        {!recentes ? (
          <p className="sutil">carregando…</p>
        ) : !recentes.length ? (
          <Vazio titulo="Nenhum projeto aberto ainda">Clique em "Abrir pasta…" e escolha a pasta do projeto no explorador de arquivos.</Vazio>
        ) : (
          <ul className="projetos">
            {recentes.map((p) => (
              <li key={p.raiz} className={classes('projeto', p.atual && 'atual', !p.existe && 'apagado')}>
                <button type="button" className="projeto-abrir" disabled={!p.existe} onClick={() => abrirRecente(p.raiz)}>
                  <Icone nome="pasta" />
                  <span className="cortado">
                    <strong>{p.nome}</strong>
                    <small className="sutil mono cortado">{p.raizCurta}</small>
                  </span>
                  <span className="projeto-info pequeno">
                    {!p.existe ? (
                      <span className="tom-texto-vermelho">a pasta não existe mais</span>
                    ) : (
                      <>
                        {p.atual && <span className="pill tom-ciano">aberto</span>}
                        {p.atencao > 0 && <span className="pill tom-magenta">{p.atencao} pede atenção</span>}
                        <span className="sutil">
                          {p.loops} loop(s) · {p.git ? p.branch : 'sem git'} · {ha(p.abertoEm)}
                        </span>
                      </>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  className="link pequeno sutil"
                  title="Tirar da lista (não apaga nada)"
                  onClick={async () => {
                    await api().esquecerProjeto(p.raiz);
                    setVersao((v) => v + 1);
                  }}
                >
                  tirar
                </button>
              </li>
            ))}
          </ul>
        )}
      </Cartao>
    </div>
  );
}
