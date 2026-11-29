import { Box, render, useApp } from 'ink';
import { createContext, useContext, useMemo, useState } from 'react';
import type { TipoDeTeste } from '../../../core/src/config.js';
import type { RegistroDeTeste } from '../../../core/src/esteira/execucao.js';
import { abrirProjeto, type Projeto } from '../../../core/src/projeto.js';
import { TelaAgente } from './agentes/TelaAgente.js';
import { TelaMemoria } from './memoria/TelaMemoria.js';
import { TelaHistorico } from './testes/TelaHistorico.js';
import { TelaTestes } from './testes/TelaTestes.js';
import { TelaLogs } from './loops/TelaLogs.js';
import { TelaLoops } from './loops/TelaLoops.js';
import { NovoLoop } from './loops/NovoLoop.js';
import { Painel } from './loops/Painel.js';
import { TelaMenu } from './menu/TelaMenu.js';
import { TelaComando } from './TelaComando.js';
import { TelaStatus } from './TelaStatus.js';

export type Tela =
  | { tipo: 'menu'; submenu?: string }
  | { tipo: 'loops' }
  | { tipo: 'loop'; nome: string }
  | { tipo: 'logs'; nome: string; etapa?: number; passo?: string }
  | { tipo: 'novoLoop' }
  | { tipo: 'testes'; tipos?: TipoDeTeste[]; registro?: RegistroDeTeste }
  | { tipo: 'historicoDeTestes' }
  | { tipo: 'comando'; titulo: string; comando: string; trilha?: string[] }
  | { tipo: 'status' }
  | { tipo: 'agente' }
  | { tipo: 'memoria' };

interface Navegacao {
  projeto: Projeto;
  ir: (tela: Tela) => void;
  /** Troca a tela atual (sem empilhar). */
  trocar: (tela: Tela) => void;
  voltar: () => void;
  sair: () => void;
}

const Contexto = createContext<Navegacao | null>(null);

export function useNavegacao(): Navegacao {
  const n = useContext(Contexto);
  if (!n) throw new Error('fora do App');
  return n;
}

export function App({ projeto, inicial }: { projeto: Projeto; inicial: Tela[] }) {
  const { exit } = useApp();
  const [pilha, setPilha] = useState<Tela[]>(inicial);
  const nav = useMemo<Navegacao>(
    () => ({
      projeto,
      ir: (tela) => setPilha((p) => [...p, tela]),
      trocar: (tela) => setPilha((p) => [...p.slice(0, -1), tela]),
      voltar: () => setPilha((p) => (p.length > 1 ? p.slice(0, -1) : p)),
      sair: () => exit(),
    }),
    [projeto, exit],
  );
  const tela = pilha[pilha.length - 1];
  const chave = `${pilha.length}-${tela.tipo}`;
  return (
    <Contexto.Provider value={nav}>
      <Box flexDirection="column">
        {tela.tipo === 'menu' && <TelaMenu key={chave} submenu={tela.submenu} />}
        {tela.tipo === 'loops' && <TelaLoops key={chave} />}
        {tela.tipo === 'loop' && <Painel key={chave} nome={tela.nome} />}
        {tela.tipo === 'logs' && <TelaLogs key={chave} nome={tela.nome} etapa={tela.etapa} passo={tela.passo} />}
        {tela.tipo === 'novoLoop' && <NovoLoop key={chave} />}
        {tela.tipo === 'testes' && <TelaTestes key={chave} tipos={tela.tipos} registro={tela.registro} />}
        {tela.tipo === 'historicoDeTestes' && <TelaHistorico key={chave} />}
        {tela.tipo === 'comando' && <TelaComando key={chave} titulo={tela.titulo} comando={tela.comando} trilha={tela.trilha} />}
        {tela.tipo === 'status' && <TelaStatus key={chave} />}
        {tela.tipo === 'agente' && <TelaAgente key={chave} />}
        {tela.tipo === 'memoria' && <TelaMemoria key={chave} />}
      </Box>
    </Contexto.Provider>
  );
}

/** Abre a interface em tela alternativa (o terminal volta como estava ao sair). */
export async function abrirInterface(inicial: Tela[] = [{ tipo: 'menu' }]) {
  const projeto = abrirProjeto();
  const tty = process.stdout.isTTY;
  if (tty) process.stdout.write('\x1b[?1049h\x1b[H');
  const app = render(<App projeto={projeto} inicial={inicial} />, { exitOnCtrlC: true });
  try {
    await app.waitUntilExit();
  } finally {
    if (tty) process.stdout.write('\x1b[?1049l');
  }
}
