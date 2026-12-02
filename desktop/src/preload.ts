/** A ponte: expõe window.aikit para as telas, sem dar acesso ao Node. */
import { contextBridge, ipcRenderer } from 'electron';
import { type ApiAikit, CANAIS } from './api.js';

const chamar =
  <T>(canal: string) =>
  (...args: unknown[]) =>
    ipcRenderer.invoke(canal, ...args) as Promise<T>;

const api: ApiAikit = {
  projeto: chamar(CANAIS.projeto),
  listarLoops: chamar(CANAIS.listarLoops),
  lerLoop: chamar(CANAIS.lerLoop),
  eventos: chamar(CANAIS.eventos),
  acao: chamar(CANAIS.acao),
  escolherPasta: chamar(CANAIS.escolherPasta),
  criarDeSpecs: chamar(CANAIS.criarDeSpecs),
  planejar: chamar(CANAIS.planejar),
  aoPlanejar(ouvinte) {
    const receber = (_: unknown, linha: string) => ouvinte(linha);
    ipcRenderer.on(CANAIS.linhaDoPlanejamento, receber);
    return () => ipcRenderer.removeListener(CANAIS.linhaDoPlanejamento, receber);
  },
  esteira: chamar(CANAIS.esteira),
  execucoes: chamar(CANAIS.execucoes),
  execucao: chamar(CANAIS.execucao),
  rodarTestes: chamar(CANAIS.rodarTestes),
  cancelarTestes: chamar(CANAIS.cancelarTestes),
  lerArquivo: chamar(CANAIS.lerArquivo),
  abrirNoSistema: chamar(CANAIS.abrirNoSistema),
  criarConfigExemplo: chamar(CANAIS.criarConfigExemplo),
  projetosRecentes: chamar(CANAIS.projetosRecentes),
  escolherProjeto: chamar(CANAIS.escolherProjeto),
  trocarProjeto: chamar(CANAIS.trocarProjeto),
  esquecerProjeto: chamar(CANAIS.esquecerProjeto),
  status: chamar(CANAIS.status),
  agentes: chamar(CANAIS.agentes),
  preferir: chamar(CANAIS.preferir),
  definirPrecoDoToken: chamar(CANAIS.definirPrecoDoToken),
  definirCotacao: chamar(CANAIS.definirCotacao),
  trocarAgente: chamar(CANAIS.trocarAgente),
  definirOrcamento: chamar(CANAIS.definirOrcamento),
  pedirAjustes: chamar(CANAIS.pedirAjustes),
  editarPlano: chamar(CANAIS.editarPlano),
  avaliacao: chamar(CANAIS.avaliacao),
  avaliar: chamar(CANAIS.avaliar),
  aoAvaliar(ouvinte) {
    const receber = (_: unknown, linha: string) => ouvinte(linha);
    ipcRenderer.on(CANAIS.linhaDaAvaliacao, receber);
    return () => ipcRenderer.removeListener(CANAIS.linhaDaAvaliacao, receber);
  },
  memoria: chamar(CANAIS.memoria),
  rodarMemoria: chamar(CANAIS.rodarMemoria),
  aoMemoria(ouvinte) {
    const receber = (_: unknown, linha: string) => ouvinte(linha);
    ipcRenderer.on(CANAIS.linhaDaMemoria, receber);
    return () => ipcRenderer.removeListener(CANAIS.linhaDaMemoria, receber);
  },
};

contextBridge.exposeInMainWorld('aikit', api);
