/**
 * O retrato ao vivo do loop (agora.json) e o log (eventos.jsonl). É a única
 * coisa que as interfaces leem enquanto o vigia trabalha.
 */
import { anexarLinha, gravarJson } from '../util/arquivos.js';
import type { CaminhosDoLoop } from './loops.js';
import type { Agora, Atividade, Nivel, Sessao } from './tipos.js';

const MAX_ATIVIDADES = 50;
const INTERVALO_MS = 250;

export class Monitor {
  agora: Agora;
  private pendente?: NodeJS.Timeout;
  contexto: { etapa?: number; passo?: string } = {};

  constructor(private readonly c: CaminhosDoLoop) {
    this.agora = { pid: process.pid, atualizadoEm: Date.now(), atividades: [], sessoes: [] };
  }

  /** Grava o agora.json no máximo 4x por segundo. */
  private gravar(imediato = false) {
    this.agora.atualizadoEm = Date.now();
    if (imediato) {
      clearTimeout(this.pendente);
      this.pendente = undefined;
      gravarJson(this.c.agora, this.agora);
      return;
    }
    if (this.pendente) return;
    this.pendente = setTimeout(() => {
      this.pendente = undefined;
      gravarJson(this.c.agora, this.agora);
    }, INTERVALO_MS);
  }

  descarregar() {
    this.gravar(true);
  }

  atualizar(parcial: Partial<Agora>) {
    Object.assign(this.agora, parcial);
    this.gravar();
  }

  log(nivel: Nivel, texto: string) {
    anexarLinha(this.c.eventos, JSON.stringify({ em: Date.now(), nivel, texto, ...this.contexto }));
  }

  aviso(texto: string) {
    this.log('aviso', texto);
    this.atualizar({ aviso: texto });
  }

  atividade(a: Atividade) {
    this.agora.atividades.push(a);
    if (this.agora.atividades.length > MAX_ATIVIDADES) this.agora.atividades.splice(0, this.agora.atividades.length - MAX_ATIVIDADES);
    if (this.agora.sessaoAtual) this.agora.sessaoAtual.turnos++;
    this.log('claude', a.tipo === 'ferramenta' ? `${a.ferramenta} ${a.texto}`.trim() : a.texto);
    this.gravar();
  }

  inicioDeSessao(rotulo: string, passo: string) {
    this.agora.sessaoAtual = { rotulo, passo, inicio: Date.now(), turnos: 0 };
    this.gravar();
  }

  fimDeSessao(sessao: Sessao) {
    this.agora.sessoes.push(sessao);
    if (this.agora.sessaoAtual?.rotulo === sessao.rotulo) this.agora.sessaoAtual = undefined;
    this.gravar();
  }
}
