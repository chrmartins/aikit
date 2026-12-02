import { useState } from 'react';
import type { InfoDoProjeto, ResumoDoLoop } from '../../../src/api.ts';
import type { Ir } from '../App.tsx';
import { api, classes, duracao, gasto } from '../apoio.ts';
import { Botao, Cartao, Icone, PillDeStatus, TOM_DO_STATUS, Vazio } from '../componentes.tsx';

/** Ordem dos cartões: o que pede atenção primeiro, os concluídos por último. */
const ORDEM = ['aguardando', 'executando', 'falhou', 'pausado', 'interrompido', 'rascunho', 'pendente', 'concluido'];

/** O roteiro de quem acabou de abrir um projeto (existente ou novo) no aikit. */
function PrimeirosPassos({ projeto, ir }: { projeto: InfoDoProjeto; ir: Ir }) {
  const [mensagem, setMensagem] = useState<string>();
  const [temConfig, setTemConfig] = useState(projeto.temConfig);
  const varios = projeto.repositorios.some((r) => r !== '.');
  const passos = [
    {
      feito: projeto.git,
      titulo: varios ? `${projeto.repositorios.length} repositórios git` : 'Repositório git',
      texto: !projeto.git
        ? 'a pasta não é um repositório git: rode `git init` e faça um commit inicial, para os loops versionarem cada entrega'
        : varios
          ? `${projeto.repositorios.join(', ')}: cada loop cria a sua branch e commita em cada repositório o que mudou nele; as suas branches não são tocadas`
          : `branch ${projeto.branch}: cada loop trabalha numa branch própria e a sua não é tocada`,
    },
    {
      feito: temConfig,
      titulo: 'Esteira de testes',
      texto: temConfig ? 'configurada em .aikit/config.json: os loops provam cada etapa com ela' : 'o aikit detecta como o projeto roda os testes (npm, Maven, Gradle, pytest…)',
      acao: temConfig ? (
        <button type="button" className="link pequeno" onClick={() => ir({ tela: 'testes' })}>
          ver a esteira
        </button>
      ) : (
        <Botao
          icone="teste"
          onClick={async () => {
            const r = await api().criarConfigExemplo();
            setMensagem(r.ok ? r.valor : r.erro);
            if (r.ok) setTemConfig(true);
          }}
        >
          Detectar os testes
        </Botao>
      ),
    },
    {
      feito: projeto.skills > 0,
      titulo: 'Memória do projeto',
      texto: projeto.skills
        ? `${projeto.skills} skill(s): os agentes seguem as convenções do projeto`
        : 'o agente estuda o código e escreve as convenções ("como fazemos aqui") para todas as sessões seguirem',
      acao: (
        <button type="button" className="link pequeno" onClick={() => ir({ tela: 'memoria' })}>
          {projeto.skills ? 'ver as skills' : 'gerar as skills'}
        </button>
      ),
    },
    {
      feito: projeto.loops > 0,
      titulo: 'Primeiro loop',
      texto: 'descreva o que melhorar, por exemplo: "aumentar a cobertura de testes do módulo de pagamentos" ou "trocar a autenticação por JWT"',
      acao: (
        <Botao tipo="primario" icone="mais" onClick={() => ir({ tela: 'novoLoop' })}>
          Novo loop
        </Botao>
      ),
    },
  ];
  return (
    <Cartao className="primeiros-passos">
      <div>
        <h2>Primeiros passos neste projeto</h2>
        <p className="sutil">Para o aikit trabalhar bem num projeto que já existe, prepare estas quatro coisas (as duas do meio são opcionais, mas fazem diferença).</p>
      </div>
      <ol>
        {passos.map((p, i) => (
          <li key={p.titulo} className={classes(p.feito && 'feito')}>
            <span className={classes('numero-passo', p.feito ? 'tom-fundo-verde' : '')}>{p.feito ? <Icone nome="check" tamanho={12} /> : i + 1}</span>
            <div>
              <strong>{p.titulo}</strong>
              <small className="sutil">{p.texto}</small>
            </div>
            {p.acao}
          </li>
        ))}
      </ol>
      {mensagem && <small className="tom-texto-verde">✓ {mensagem}</small>}
    </Cartao>
  );
}

export function ListaDeLoops({ loops, projeto, ir }: { loops?: ResumoDoLoop[]; projeto?: InfoDoProjeto; ir: Ir }) {
  if (!loops) return <div className="carregando">carregando…</div>;
  const ordenados = [...loops].sort((a, b) => ORDEM.indexOf(a.status) - ORDEM.indexOf(b.status));
  const aguardando = ordenados.filter((l) => l.status === 'aguardando');
  return (
    <div className="pilha">
      <div className="cabecalho-pagina">
        <div>
          <h1>Loops</h1>
          <p className="sutil">Cada loop entrega um objetivo em fases e etapas, com verificação e commit em cada uma.</p>
        </div>
        <Botao tipo="primario" icone="mais" onClick={() => ir({ tela: 'novoLoop' })}>
          Novo loop
        </Botao>
      </div>

      {aguardando.map(({ loop }) => (
        <button key={loop.nome} type="button" className="faixa faixa-magenta clicavel" onClick={() => ir({ tela: 'loop', nome: loop.nome })}>
          <Icone nome="aviso" />
          <div>
            <strong>{loop.nome} está aguardando você</strong>
            <span>{loop.ultimaExecucao?.oQueFazer ?? loop.ultimaExecucao?.motivo ?? 'abra o loop para ver o que fazer'}</span>
          </div>
          <Icone nome="seta" />
        </button>
      ))}

      {projeto?.escolhido && (!projeto.git || !projeto.temConfig || !projeto.skills || !ordenados.length) && <PrimeirosPassos projeto={projeto} ir={ir} />}
      {projeto && !projeto.escolhido && (
        <Vazio titulo="Nenhum projeto escolhido">
          <button type="button" className="link" onClick={() => ir({ tela: 'projetos' })}>
            Escolha a pasta do projeto
          </button>{' '}
          em que o aikit vai trabalhar.
        </Vazio>
      )}

      <div className="grade-cartoes">
        {ordenados.map(({ loop, status }) => {
          const todas = loop.fases.flatMap((f) => f.etapas);
          const feitas = todas.filter((e) => e.status === 'entregue').length;
          const atual = loop.iteracao?.etapa;
          return (
            <button key={loop.nome} type="button" className="cartao cartao-loop clicavel" onClick={() => ir({ tela: 'loop', nome: loop.nome })}>
              <div className="linha-entre">
                <span className="mono forte">{loop.nome}</span>
                <PillDeStatus status={status} />
              </div>
              <p className="sutil cortado">{loop.titulo}</p>
              <div className="mini-fases">
                {loop.fases.map((f) => (
                  <div key={f.nome} className="mini-fase" title={`${f.nome}: ${f.etapas.filter((e) => e.status === 'entregue').length}/${f.etapas.length}`}>
                    {f.etapas.map((e) => (
                      <span
                        key={e.numero}
                        className={
                          e.status === 'entregue'
                            ? 'mini-no tom-fundo-verde'
                            : e.numero === atual
                              ? `mini-no tom-fundo-${TOM_DO_STATUS[status]} ${status === 'executando' ? 'pulsa' : ''}`
                              : 'mini-no'
                        }
                      />
                    ))}
                  </div>
                ))}
              </div>
              <div className="linha-entre sutil mono pequeno">
                <span>
                  {feitas} de {todas.length} etapas
                </span>
                <span>
                  {duracao(loop.totais.duracaoMs)} · {gasto(loop.totais.custo, loop.totais.tokens, loop.config.agente)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
      {ordenados.length > 0 && (
        <Cartao className="dica">
          <span className="sutil">
            Os loops rodam num processo separado (o vigia): fechar o aikit não para nada. O terminal e o desktop mostram os mesmos loops.
          </span>
        </Cartao>
      )}
    </div>
  );
}
