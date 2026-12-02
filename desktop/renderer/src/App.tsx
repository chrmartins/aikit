import { useEffect, useState } from 'react';
import { api, classes, definirPrecos, usePolling } from './apoio.ts';
import { Icone, type NomeDoIcone } from './componentes.tsx';
import { Avaliacao } from './telas/Avaliacao.tsx';
import { DetalheDaEtapa } from './telas/DetalheDaEtapa.tsx';
import { ListaDeLoops } from './telas/ListaDeLoops.tsx';
import { Memoria } from './telas/Memoria.tsx';
import { Projetos } from './telas/Projetos.tsx';
import { NovoLoop } from './telas/NovoLoop.tsx';
import { PainelDoLoop } from './telas/PainelDoLoop.tsx';
import { Status } from './telas/Status.tsx';
import { Testes } from './telas/Testes.tsx';

export type Rota =
  | { tela: 'loops' }
  | { tela: 'loop'; nome: string; editar?: boolean }
  | { tela: 'etapa'; nome: string; etapa?: number }
  | { tela: 'novoLoop' }
  | { tela: 'testes'; execucao?: string }
  | { tela: 'memoria' }
  | { tela: 'avaliacao' }
  | { tela: 'projetos' }
  | { tela: 'status' };

export type Ir = (rota: Rota) => void;

type Tema = 'escuro' | 'claro';

function lerTema(): Tema {
  try {
    const salvo = localStorage.getItem('aikit:tema');
    if (salvo === 'claro' || salvo === 'escuro') return salvo;
  } catch {
    // sem armazenamento: segue o sistema
  }
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'escuro';
}

const ITENS: { grupo: string; itens: { rota: Rota; nome: string; icone: NomeDoIcone }[] }[] = [
  { grupo: 'Projeto', itens: [{ rota: { tela: 'projetos' }, nome: 'Projetos', icone: 'pasta' }] },
  {
    grupo: 'Desenvolvimento',
    itens: [
      { rota: { tela: 'loops' }, nome: 'Loops', icone: 'loop' },
      { rota: { tela: 'novoLoop' }, nome: 'Novo loop', icone: 'mais' },
      { rota: { tela: 'memoria' }, nome: 'Memória do projeto', icone: 'pasta' },
    ],
  },
  { grupo: 'Testes', itens: [{ rota: { tela: 'testes' }, nome: 'Esteira de testes', icone: 'teste' }] },
  {
    grupo: 'Configuração',
    itens: [
      { rota: { tela: 'status' }, nome: 'Status', icone: 'status' },
      { rota: { tela: 'avaliacao' }, nome: 'Avaliação do aikit', icone: 'teste' },
    ],
  },
];

/** Em que item da lateral cada tela fica. */
const SECAO: Record<Rota['tela'], Rota['tela']> = { loops: 'loops', loop: 'loops', etapa: 'loops', novoLoop: 'novoLoop', memoria: 'memoria', avaliacao: 'avaliacao', projetos: 'projetos', testes: 'testes', status: 'status' };

/** A tela inicial pelo hash (#loop=demo, #etapa=demo:3, #testes, #novo, #status), usado nas capturas. */
function rotaInicial(): Rota {
  const [tela, valor = ''] = decodeURIComponent(window.location.hash.slice(1)).split('=');
  if (tela === 'loop' && valor) return { tela: 'loop', nome: valor };
  if (tela === 'editar' && valor) return { tela: 'loop', nome: valor, editar: true };
  if (tela === 'etapa' && valor) {
    const [nome, etapa] = valor.split(':');
    return { tela: 'etapa', nome, etapa: etapa ? Number(etapa) : undefined };
  }
  if (tela === 'testes') return { tela: 'testes', execucao: valor || undefined };
  if (tela === 'novo') return { tela: 'novoLoop' };
  if (tela === 'status') return { tela: 'status' };
  if (tela === 'memoria') return { tela: 'memoria' };
  if (tela === 'avaliacao') return { tela: 'avaliacao' };
  if (tela === 'projetos') return { tela: 'projetos' };
  return { tela: 'loops' };
}

export function App() {
  const [rota, setRota] = useState<Rota>(rotaInicial);
  const [tema, setTema] = useState<Tema>(lerTema);
  // muda quando a pessoa troca de projeto: as consultas recomeçam na hora
  const [geracao, setGeracao] = useState(0);
  const projeto = usePolling(() => api().projeto(), 5000, [geracao]);
  const loops = usePolling(() => api().listarLoops(), 2000, [geracao]);
  // o gasto em tokens mostra a estimativa em $ com o preço desta máquina
  definirPrecos(projeto?.precos, projeto?.cotacao);
  const [inicioDecidido, setInicioDecidido] = useState(false);

  // sem projeto escolhido (primeira vez), a janela começa na tela Projetos
  useEffect(() => {
    if (!projeto || inicioDecidido) return;
    setInicioDecidido(true);
    if (!projeto.escolhido && !window.location.hash) setRota({ tela: 'projetos' });
  }, [projeto, inicioDecidido]);
  const aguardando = loops?.filter((l) => l.status === 'aguardando').length ?? 0;
  const executando = loops?.filter((l) => l.status === 'executando').length ?? 0;

  useEffect(() => {
    document.documentElement.dataset.tema = tema;
    try {
      localStorage.setItem('aikit:tema', tema);
    } catch {
      // sem armazenamento: o tema vale só nesta sessão
    }
  }, [tema]);

  return (
    <div className="app">
      <aside className="lateral">
        <div className="marca">
          <span className="logo">ai</span>
          <div>
            <strong>aikit</strong>
            <small className="mono">v{projeto?.versao ?? '…'} · desktop</small>
          </div>
        </div>
        <nav>
          {ITENS.map((g) => (
            <div key={g.grupo} className="grupo">
              <span className="grupo-titulo">{g.grupo}</span>
              {g.itens.map((item) => {
                const ativo = SECAO[rota.tela] === item.rota.tela;
                const contador = item.rota.tela === 'loops' ? aguardando || executando : 0;
                return (
                  <button key={item.nome} type="button" className={classes('item', ativo && 'ativo')} onClick={() => setRota(item.rota)}>
                    <Icone nome={item.icone} />
                    <span>{item.nome}</span>
                    {contador > 0 && <span className={classes('contador', aguardando ? 'tom-magenta' : 'tom-ciano')}>{contador}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
        <footer className="rodape-lateral mono">
          <button type="button" className="projeto-atual" title={`${projeto?.raiz ?? ''} · clique para trocar de projeto`} onClick={() => setRota({ tela: 'projetos' })}>
            <Icone nome="pasta" tamanho={13} /> {projeto?.escolhido ? projeto.raizCurta : 'escolher projeto…'}
          </button>
          {!projeto?.escolhido ? null : projeto.git ? (
            <span className="tom-texto-ciano">
              <Icone nome="branch" tamanho={13} /> {projeto.branch}
            </span>
          ) : (
            <span className="tom-texto-ambar">sem git: entregas sem commit</span>
          )}
        </footer>
      </aside>
      <div className="conteudo">
        <header className="topo">
          <div className="topo-titulo">{projeto?.raizCurta}</div>
          <button type="button" className="botao botao-fantasma" onClick={() => setTema(tema === 'escuro' ? 'claro' : 'escuro')} title="Trocar o tema">
            <Icone nome={tema === 'escuro' ? 'sol' : 'lua'} />
          </button>
        </header>
        <main className="pagina">
          {rota.tela === 'projetos' && <Projetos ir={setRota} aoTrocar={() => setGeracao((g) => g + 1)} />}
          {rota.tela === 'loops' && <ListaDeLoops key={geracao} loops={loops} projeto={projeto} ir={setRota} />}
          {rota.tela === 'loop' && <PainelDoLoop key={rota.nome} nome={rota.nome} ir={setRota} editar={rota.editar} />}
          {rota.tela === 'etapa' && <DetalheDaEtapa key={`${rota.nome}-${rota.etapa}`} nome={rota.nome} numero={rota.etapa} ir={setRota} />}
          {rota.tela === 'novoLoop' && <NovoLoop ir={setRota} />}
          {rota.tela === 'testes' && <Testes inicial={rota.execucao} />}
          {rota.tela === 'memoria' && <Memoria />}
          {rota.tela === 'avaliacao' && <Avaliacao />}
          {rota.tela === 'status' && <Status />}
        </main>
      </div>
    </div>
  );
}
