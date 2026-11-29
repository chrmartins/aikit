/** Planejamento de um loop novo a partir de um objetivo: uma sessão do Claude, só de leitura. */
import fs from 'node:fs';
import { lerConfig, NOME_DO_TIPO } from '../config.js';
import { garantirAikit, type Projeto } from '../projeto.js';
import type { IdAgente } from '../agentes/agentes.js';
import { agentePadrao, modeloPreferido } from '../agentes/preferencias.js';
import { respostaEstruturada, sessaoDoAgente } from '../agentes/sessao.js';
import { caminhos, criarLoop, montarLoop, NOME_VALIDO, type PlanoNovo } from './loops.js';
import { ESQUEMA_PLANO, montarPrompt, textoDosRepositorios } from './prompts.js';
import type { Atividade, Loop } from './tipos.js';

export interface OpcoesDoPlanejamento {
  /** Sem valor: o agente preferido desta máquina. */
  agente?: IdAgente;
  /** Sem valor: o modelo preferido do agente nesta máquina. */
  modelo?: string;
  sinal?: AbortSignal;
  aoAtividade?: (a: Atividade) => void;
  aoLog?: (texto: string) => void;
}

/** A esteira de testes do projeto, para o planejador escolher as verificações. */
function textoDaEsteira(projeto: Projeto): string {
  const estagios = lerConfig(projeto).esteira?.estagios ?? [];
  if (!estagios.length) return 'O projeto ainda não tem esteira de testes em `.aikit/config.json`.';
  return [
    'O projeto tem uma **esteira de testes** em `.aikit/config.json`:',
    ...estagios.map((e) => `- ${e.nome} (tipo \`${e.tipo}\`, ${NOME_DO_TIPO[e.tipo]}): ${e.suites.map((s) => `\`${s.comando}\``).join(', ')}`),
    '',
    'Prefira uma verificação de esteira, como `{ "rotulo": "Testes", "comando": "", "esteira": ["unitario", "funcional"] }`,',
    'em vez de repetir os comandos. Deixe os integrados (lentos) para a última etapa de cada fase, se fizer sentido.',
  ].join('\n');
}

export async function planejarLoop(projeto: Projeto, nome: string, objetivo: string, o: OpcoesDoPlanejamento = {}): Promise<Loop> {
  if (!NOME_VALIDO.test(nome)) throw new Error('o nome precisa ser kebab-case (ex.: app-mobile)');
  if (!objetivo.trim()) throw new Error('descreva o objetivo do loop');
  const c = caminhos(projeto, nome);
  if (fs.existsSync(c.json)) throw new Error(`já existe um loop chamado "${nome}"`);
  garantirAikit(projeto);
  const agente = o.agente ?? agentePadrao();
  const modelo = o.modelo ?? (modeloPreferido(agente) || undefined);
  const fim = await sessaoDoAgente({
    agente,
    seguranca: lerConfig(projeto).seguranca,
    rotulo: 'planejar',
    passo: 'planejar',
    tarefa: 'planejar',
    prompt: montarPrompt('planejar', { NOME: nome, OBJETIVO: objetivo.trim(), ESTEIRA: textoDaEsteira(projeto), REPOSITORIOS: textoDosRepositorios(projeto) }),
    raiz: projeto.raiz,
    pasta: c.sessoes,
    modelo,
    esquema: ESQUEMA_PLANO,
    timeoutMs: 30 * 60_000,
    ociosoMs: 10 * 60_000,
    sinal: o.sinal,
    aoAtividade: o.aoAtividade,
    aoLog: o.aoLog,
  });
  if (!fim.ok) {
    fs.rmSync(c.pasta, { recursive: true, force: true });
    throw new Error(`o planejamento falhou: ${fim.erro}`);
  }
  const plano = respostaEstruturada<PlanoNovo>(fim.resultado);
  if (!plano?.fases?.some((f) => f.etapas?.length)) throw new Error('o Claude não devolveu fases e etapas');
  const loop = montarLoop(nome, plano, 'objetivo', objetivo.trim());
  loop.config.agente = agente;
  if (modelo) loop.config.modelo = modelo;
  loop.totais.custo = fim.resultado?.custo ?? 0;
  loop.totais.sessoes = 1;
  loop.totais.turnos = fim.resultado?.turnos ?? 0;
  criarLoop(projeto, loop);
  return loop;
}
