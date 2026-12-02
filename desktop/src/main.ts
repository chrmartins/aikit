/**
 * Processo principal do desktop: abre a janela e atende as telas pelo IPC.
 * Lê o .aikit/ com o mesmo core do CLI. O que é demorado roda fora da janela:
 * o vigia (iniciado pelo core, via CLI) e o planejamento (CLI sem tela).
 * A esteira de testes roda aqui mesmo, e o registro vai para .aikit/testes/.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell } from 'electron';
import { arquivoDeConfig, criarConfigDoProjeto, lerConfig, type TipoDeTeste } from '../../core/src/config.js';
import { executarEsteira, lerExecucao, listarExecucoes, novoRegistro, type RegistroDeTeste } from '../../core/src/esteira/execucao.js';
import { AGENTES, ehIdDeAgente, type IdAgente } from '../../core/src/agentes/agentes.js';
import { agentePadrao, arquivoDePreferencias, COTACAO_PADRAO, PRECOS_PADRAO, REFERENCIA_DOS_VALORES, definirCotacao, definirPrecoDoToken, detectarAgentes, lerPreferencias, preferir } from '../../core/src/agentes/preferencias.js';
import { ajustarGarantias, alternarPausa, aprovar, conferir, definirOrcamento, descartar, type Garantias, iniciar, parar, trocarAgente } from '../../core/src/loops/controle.js';
import { editarPlano, type OperacaoDoPlano, travaDaEtapa } from '../../core/src/loops/edicao.js';
import { aprovarFase, pedirAjustes } from '../../core/src/loops/fases.js';
import { limitesDoOrcamento, limitesSemMedida } from '../../core/src/loops/orcamento.js';
import type { Orcamento } from '../../core/src/loops/tipos.js';
import {
  caminhos,
  criarDeSpecs,
  lerAgora,
  lerControle,
  lerEventos,
  lerLoop,
  listarLoops,
  NOME_VALIDO,
  ordenarPorStatus,
  statusEfetivo,
} from '../../core/src/loops/loops.js';
import { abrirProjeto, ARGS_NODE, ENTRADA_CLI, NODE, type Projeto, VERSAO } from '../../core/src/projeto.js';
import { esquecerProjeto, projetosRecentes, registrarProjeto, ultimoProjeto } from '../../core/src/recentes.js';
import { agenteFalso, anteriorComparavel, comparar, listarCenarios, listarRelatorios } from '../../core/src/avaliacao/avaliacao.js';
import { aprendizadosDosLoops } from '../../core/src/memoria/geracao.js';
import { contextoDoProjeto, listarSkills, pastaDeSkillsDoAgente } from '../../core/src/memoria/skills.js';
import { checarAmbiente } from '../../core/src/status.js';
import { mensagemDeErro, til } from '../../core/src/util/formato.js';
import { branchDoProjeto } from '../../core/src/repositorios.js';
import { type AcaoDoLoop, CANAIS, type EstadoDoLoop, type Resposta } from './api.js';

const aqui = path.dirname(fileURLToPath(import.meta.url));

/** --raiz <pasta> (ou --raiz=<pasta>) ou AIKIT_RAIZ; sem eles, undefined (a janela abre na escolha de projeto). */
function raizPedida(): string | undefined {
  const args = process.argv;
  const i = args.indexOf('--raiz');
  if (i >= 0 && args[i + 1]) return args[i + 1];
  const igual = args.find((a) => a.startsWith('--raiz='));
  return igual ? igual.slice('--raiz='.length) : process.env.AIKIT_RAIZ;
}

const pedida = raizPedida();
/** O projeto aberto. Muda quando a pessoa escolhe outro na tela Projetos. */
let projeto: Projeto = abrirProjeto(pedida ?? ultimoProjeto() ?? app.getPath('home'));
/** Sem projeto pedido nem recente, a janela começa na escolha de projeto. */
let escolhido = !!pedida || !!ultimoProjeto();

function usarProjeto(raiz: string) {
  if (!fs.existsSync(raiz)) throw new Error(`a pasta não existe: ${raiz}`);
  projeto = abrirProjeto(raiz);
  escolhido = true;
  // o vigia e o CLI sem tela precisam achar o projeto mesmo fora da pasta atual
  process.env.AIKIT_RAIZ = projeto.raiz;
  registrarProjeto(projeto.raiz);
  for (const j of BrowserWindow.getAllWindows()) j.setTitle(`aikit · ${path.basename(projeto.raiz)}`);
}
if (escolhido) usarProjeto(projeto.raiz);

const responder = async <T = undefined>(fazer: () => T | Promise<T>): Promise<Resposta<T>> => {
  try {
    return { ok: true, valor: await fazer() };
  } catch (erro) {
    return { ok: false, erro: mensagemDeErro(erro) };
  }
};

/** Caminho relativo à raiz, sem sair dela. */
function dentroDaRaiz(relativo: string): string {
  const absoluto = path.resolve(projeto.raiz, relativo);
  if (absoluto !== projeto.raiz && !absoluto.startsWith(projeto.raiz + path.sep)) throw new Error('caminho fora do projeto');
  return absoluto;
}

// ─── loops ───────────────────────────────────────────────────────────────────

ipcMain.handle(CANAIS.projeto, () => ({
  raiz: projeto.raiz,
  raizCurta: til(projeto.raiz),
  git: projeto.git,
  branch: branchDoProjeto(projeto),
  repositorios: projeto.repositorios,
  versao: VERSAO,
  temConfig: fs.existsSync(arquivoDeConfig(projeto)),
  escolhido,
  skills: listarSkills(projeto.raiz).length,
  loops: listarLoops(projeto).length,
  precos: lerPreferencias().precos ?? {},
  cotacao: lerPreferencias().cotacao,
  referenciaDosValores: { cotacao: COTACAO_PADRAO, precos: PRECOS_PADRAO, data: REFERENCIA_DOS_VALORES },
}));

ipcMain.handle(CANAIS.projetosRecentes, () => projetosRecentes().map((p) => ({ ...p, atual: escolhido && p.raiz === projeto.raiz })));

/** Abre o explorador de pastas do sistema e passa a trabalhar no projeto escolhido. */
ipcMain.handle(CANAIS.escolherProjeto, async () => {
  const janela = BrowserWindow.getFocusedWindow();
  const opcoes = { title: 'Escolha a pasta do projeto', defaultPath: path.dirname(projeto.raiz), properties: ['openDirectory' as const, 'createDirectory' as const] };
  const r = janela ? await dialog.showOpenDialog(janela, opcoes) : await dialog.showOpenDialog(opcoes);
  if (r.canceled || !r.filePaths[0]) return { ok: true, valor: false };
  return responder(() => {
    usarProjeto(r.filePaths[0]);
    return true;
  });
});

ipcMain.handle(CANAIS.trocarProjeto, (_e, raiz: string) => responder(() => usarProjeto(raiz)));
ipcMain.handle(CANAIS.esquecerProjeto, (_e, raiz: string) => responder(() => esquecerProjeto(raiz)));

ipcMain.handle(CANAIS.listarLoops, () => ordenarPorStatus(projeto, listarLoops(projeto)).map((loop) => ({ loop, status: statusEfetivo(projeto, loop) })));

ipcMain.handle(CANAIS.lerLoop, (_e, nome: string): EstadoDoLoop | null => {
  const loop = lerLoop(projeto, nome);
  if (!loop) return null;
  const c = caminhos(projeto, nome);
  const status = statusEfetivo(projeto, loop);
  return {
    loop,
    status,
    agora: status === 'executando' ? lerAgora(c) : undefined,
    pausaPedida: lerControle(c).pausar,
    impedimentos: conferir(projeto, loop),
    orcamento: limitesDoOrcamento(loop),
    orcamentoSemMedida: limitesSemMedida(loop.config.orcamento, loop.config.agente ?? 'claude'),
    travas: Object.fromEntries(
      loop.fases
        .flatMap((f) => f.etapas)
        .map((e) => [e.numero, travaDaEtapa(loop, e)] as const)
        .filter((x): x is readonly [number, string] => !!x[1]),
    ),
  };
});

ipcMain.handle(CANAIS.eventos, (_e, nome: string, desde: number) => {
  const todos = lerEventos(caminhos(projeto, nome));
  return { eventos: todos.slice(Math.max(0, desde)), total: todos.length };
});

ipcMain.handle(CANAIS.acao, (_e, nome: string, acao: AcaoDoLoop) =>
  responder(async () => {
    if (acao === 'iniciar') await iniciar(projeto, nome);
    else if (acao === 'pausar') alternarPausa(projeto, nome);
    else if (acao === 'parar') parar(projeto, nome);
    else if (acao === 'aprovar') aprovar(projeto, nome);
    else if (acao === 'descartar') descartar(projeto, nome);
    else if (acao === 'aprovarFase') aprovarFase(projeto, nome);
    return undefined;
  }),
);

ipcMain.handle(CANAIS.escolherPasta, async () => {
  const janela = BrowserWindow.getFocusedWindow();
  const opcoes = { title: 'Pasta com as specs (.md)', defaultPath: projeto.raiz, properties: ['openDirectory' as const] };
  const r = janela ? await dialog.showOpenDialog(janela, opcoes) : await dialog.showOpenDialog(opcoes);
  return r.canceled ? null : (r.filePaths[0] ?? null);
});

const agenteValido = (agente: unknown): IdAgente => {
  if (!ehIdDeAgente(agente)) throw new Error(`agente desconhecido: ${String(agente)}`);
  return agente;
};

ipcMain.handle(CANAIS.criarDeSpecs, (_e, nome: string, pasta: string, agente: IdAgente, modelo: string, garantias: Garantias) =>
  responder(() => {
    if (!NOME_VALIDO.test(nome)) throw new Error('o nome precisa ser kebab-case (ex.: app-mobile)');
    if (lerLoop(projeto, nome)) throw new Error(`já existe um loop "${nome}"`);
    criarDeSpecs(projeto, nome, pasta, {}, { agente: agenteValido(agente), modelo: modelo.trim() });
    ajustarGarantias(projeto, nome, garantias ?? {});
    return undefined;
  }),
);

/** Roda um comando do CLI sem tela e manda cada linha da saída para a janela, no canal dado. */
function rodarNoCli(evento: Electron.IpcMainInvokeEvent, canal: string, args: string[]): Promise<undefined> {
  return new Promise((resolver, rejeitar) => {
    const filho = spawn(NODE, [...ARGS_NODE, ENTRADA_CLI, ...args], { cwd: projeto.raiz, env: process.env });
    let resto = '';
    let ultima = '';
    const ler = (pedaco: Buffer) => {
      const linhas = (resto + pedaco.toString()).split('\n');
      resto = linhas.pop() ?? '';
      for (const linha of linhas.filter(Boolean)) {
        ultima = linha;
        evento.sender.send(canal, linha);
      }
    };
    filho.stdout.on('data', ler);
    filho.stderr.on('data', ler);
    filho.on('error', (erro) => rejeitar(new Error(`não consegui rodar o CLI com "${NODE}": ${erro.message}`)));
    filho.on('exit', (codigo) => (codigo === 0 ? resolver(undefined) : rejeitar(new Error(ultima || `o comando terminou com código ${codigo}`))));
  });
}

ipcMain.handle(CANAIS.editarPlano, (_e, nome: string, operacao: OperacaoDoPlano) => responder(() => editarPlano(projeto, nome, operacao).descricao));

ipcMain.handle(CANAIS.pedirAjustes, (_e, nome: string, texto: string) =>
  responder(() => {
    pedirAjustes(projeto, nome, texto);
    return undefined;
  }),
);

ipcMain.handle(CANAIS.definirOrcamento, (_e, nome: string, orcamento: Partial<Record<keyof Orcamento, number | null>>) =>
  responder(() => {
    definirOrcamento(projeto, nome, orcamento);
    return undefined;
  }),
);

ipcMain.handle(CANAIS.avaliacao, () => {
  const agente = agentePadrao();
  return {
    cenarios: listarCenarios(projeto),
    relatorios: listarRelatorios(projeto)
      .slice(0, 30)
      .map((r) => {
        const anterior = anteriorComparavel(projeto, r);
        return anterior ? { ...r, comparacao: { anterior: anterior.id, promptsIguais: anterior.prompts === r.prompts, itens: comparar(anterior, r) } } : r;
      }),
    falso: agenteFalso(agente),
    agente: AGENTES[agente].nome,
  };
});

/** A avaliação roda no CLI sem tela (a confirmação de gasto foi feita na janela). */
ipcMain.handle(CANAIS.avaliar, (evento, cenarios: string[], repeticoes: number) =>
  responder(() =>
    rodarNoCli(evento, CANAIS.linhaDaAvaliacao, [
      'avaliar',
      '--confirmar',
      ...(cenarios.length ? [`--cenario=${cenarios.join(',')}`] : []),
      `--repeticoes=${Math.max(1, Math.round(repeticoes))}`,
    ]).catch((erro) => {
      // o CLI sai com código 1 quando algum cenário não passa: a avaliação em si deu certo
      if (/relatório: \.aikit\/avaliacoes\//.test(String(erro))) return undefined;
      throw erro;
    }),
  ),
);

ipcMain.handle(CANAIS.memoria, () => ({
  pasta: pastaDeSkillsDoAgente(agentePadrao()),
  contexto: contextoDoProjeto(projeto.raiz),
  skills: listarSkills(projeto.raiz),
  aprendizados: aprendizadosDosLoops(projeto),
}));

ipcMain.handle(CANAIS.rodarMemoria, (evento, acao: 'gerar' | 'consolidar') =>
  responder(() => rodarNoCli(evento, CANAIS.linhaDaMemoria, [acao === 'gerar' ? 'memoria:gerar' : 'memoria:consolidar'])),
);

/** O planejamento roda no CLI sem tela; a saída vai linha a linha para a janela. */
ipcMain.handle(CANAIS.planejar, (evento, nome: string, objetivo: string, agente: IdAgente, modelo: string, garantias: Garantias) =>
  responder(
    () =>
      new Promise<undefined>((resolver, rejeitar) => {
        if (!NOME_VALIDO.test(nome)) return rejeitar(new Error('o nome precisa ser kebab-case (ex.: app-mobile)'));
        const args = [...ARGS_NODE, ENTRADA_CLI, 'loops:new', `--nome=${nome}`, `--objetivo=${objetivo}`, `--agente=${agenteValido(agente)}`, `--modelo=${modelo.trim()}`,
          ...(garantias?.revisar === false ? ['--sem-revisao'] : []),
          ...(garantias?.exigirTestes ? ['--exigir-testes'] : []),
          ...(garantias?.branchPropria === false ? ['--sem-branch'] : []),
          ...(garantias?.aprovarFases === false ? ['--aprovar-fases=nao'] : [])];
        const filho = spawn(NODE, args, { cwd: projeto.raiz, env: process.env });
        let resto = '';
        let ultima = '';
        const ler = (pedaco: Buffer) => {
          const linhas = (resto + pedaco.toString()).split('\n');
          resto = linhas.pop() ?? '';
          for (const linha of linhas.filter(Boolean)) {
            ultima = linha;
            evento.sender.send(CANAIS.linhaDoPlanejamento, linha);
          }
        };
        filho.stdout.on('data', ler);
        filho.stderr.on('data', ler);
        filho.on('error', (erro) => rejeitar(new Error(`não consegui rodar o CLI com "${NODE}": ${erro.message}`)));
        filho.on('exit', (codigo) => (codigo === 0 ? resolver(undefined) : rejeitar(new Error(ultima || `o planejamento terminou com código ${codigo}`))));
      }),
  ),
);

// ─── esteira de testes ───────────────────────────────────────────────────────

let execucaoAtual: { registro: RegistroDeTeste; controle: AbortController } | undefined;

ipcMain.handle(CANAIS.esteira, () => lerConfig(projeto).esteira?.estagios ?? []);
ipcMain.handle(CANAIS.execucoes, () => listarExecucoes(projeto).slice(0, 50));
ipcMain.handle(CANAIS.execucao, (_e, id: string) =>
  execucaoAtual?.registro.id === id ? structuredClone(execucaoAtual.registro) : (lerExecucao(projeto, id) ?? null),
);

ipcMain.handle(CANAIS.rodarTestes, (_e, tipos: TipoDeTeste[]) =>
  responder(() => {
    if (execucaoAtual?.registro.desfecho === 'executando') throw new Error('a esteira já está rodando');
    const config = lerConfig(projeto);
    const registro = novoRegistro(projeto, config, { tipos, origem: 'manual (desktop)' });
    const controle = new AbortController();
    execucaoAtual = { registro, controle };
    void executarEsteira(projeto, config, { tipos, origem: 'manual (desktop)', sinal: controle.signal }, registro);
    return registro.id;
  }),
);

ipcMain.handle(CANAIS.cancelarTestes, () => execucaoAtual?.controle.abort());

// ─── arquivos e ambiente ─────────────────────────────────────────────────────

ipcMain.handle(CANAIS.lerArquivo, (_e, relativo: string) => {
  try {
    return fs.readFileSync(dentroDaRaiz(relativo), 'utf8');
  } catch {
    return '';
  }
});

ipcMain.handle(CANAIS.abrirNoSistema, async (_e, relativo: string) => {
  await shell.openPath(dentroDaRaiz(relativo));
});

ipcMain.handle(CANAIS.criarConfigExemplo, () =>
  responder(async () => {
    const r = await criarConfigDoProjeto(projeto);
    if (!r.criado) throw new Error(r.descricao);
    return r.descricao;
  }),
);

ipcMain.handle(CANAIS.status, () => checarAmbiente(projeto));

ipcMain.handle(CANAIS.agentes, () => ({
  agentes: detectarAgentes(true).map((a) => ({ ...a, modelos: AGENTES[a.id].modelos, informaCusto: AGENTES[a.id].informaCusto })),
  padrao: agentePadrao(),
  modelos: lerPreferencias().modelos ?? {},
  arquivo: til(arquivoDePreferencias()),
}));

ipcMain.handle(CANAIS.preferir, (_e, agente: IdAgente, modelo: string) => responder(() => preferir(agenteValido(agente), modelo)));

ipcMain.handle(CANAIS.definirPrecoDoToken, (_e, agente: IdAgente, valor: number) => responder(() => definirPrecoDoToken(agenteValido(agente), Number(valor) || undefined)));

ipcMain.handle(CANAIS.definirCotacao, (_e, valor: number) => responder(() => definirCotacao(Number(valor) || undefined)));

ipcMain.handle(CANAIS.trocarAgente, (_e, nome: string, agente: IdAgente, modelo: string) => responder(() => trocarAgente(projeto, nome, agenteValido(agente), modelo)));

// ─── janela ──────────────────────────────────────────────────────────────────

function abrirJanela() {
  const janela = new BrowserWindow({
    width: 1440,
    height: 940,
    minWidth: 1024,
    minHeight: 680,
    title: `aikit · ${path.basename(projeto.raiz)}`,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0b0f14' : '#f6f8fa',
    show: false,
    webPreferences: {
      preload: path.join(aqui, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  janela.once('ready-to-show', () => janela.show());
  // AIKIT_CAPTURA=<arquivo.png>: abre a tela de AIKIT_TELA (ex.: "loop=demo"), salva a imagem e fecha
  const captura = process.env.AIKIT_CAPTURA;
  if (captura)
    janela.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        const imagem = await janela.webContents.capturePage();
        fs.writeFileSync(captura, imagem.toPNG());
        app.quit();
      }, Number(process.env.AIKIT_CAPTURA_ESPERA ?? 2500));
    });
  // links externos abrem no navegador, nunca dentro do app
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  void janela.loadFile(path.join(aqui, 'renderer', 'index.html'), process.env.AIKIT_TELA ? { hash: process.env.AIKIT_TELA } : undefined);
}

app.whenReady().then(() => {
  abrirJanela();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) abrirJanela();
  });
});

// a esteira em andamento é cancelada ao fechar; o vigia dos loops continua sozinho
app.on('window-all-closed', () => {
  execucaoAtual?.controle.abort();
  if (process.platform !== 'darwin') app.quit();
});
