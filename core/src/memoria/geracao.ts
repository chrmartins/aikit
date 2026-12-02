/**
 * Gerar e consolidar a memória do projeto, fora dos loops:
 *
 * - gerar: uma sessão do agente estuda o repositório e escreve skills de
 *   convenções ("como fazemos aqui") em .claude/skills/ (.github/skills/ com
 *   o Copilot) e, num projeto sem instruções para agentes, o AGENTS.md;
 * - consolidar: uma sessão lê os aprendizados dos loops e os transforma em
 *   skills novas ou em atualizações das que existem.
 *
 * As skills ficam sem commit: quem revisa e versiona é uma pessoa.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IdAgente } from '../agentes/agentes.js';
import { agentePadrao, modeloPreferido } from '../agentes/preferencias.js';
import { respostaEstruturada, sessaoDoAgente } from '../agentes/sessao.js';
import { lerConfig } from '../config.js';
import { caminhos, listarLoops } from '../loops/loops.js';
import { montarPrompt } from '../loops/prompts.js';
import type { Atividade } from '../loops/tipos.js';
import { garantirAikit, type Projeto } from '../projeto.js';
import { arquivoDeAprendizados, linhasDeAprendizado } from './aprendizados.js';
import { contextoDoProjeto, listarSkills, pastaDeSkillsDoAgente, PASTA_DE_SKILLS, type Skill } from './skills.js';

export const ESQUEMA_MEMORIA = {
  type: 'object',
  required: ['criadas', 'atualizadas', 'resumo'],
  properties: {
    criadas: { type: 'array', items: { type: 'string' } },
    atualizadas: { type: 'array', items: { type: 'string' } },
    resumo: { type: 'string' },
  },
};

export interface OpcoesDeMemoria {
  agente?: IdAgente;
  modelo?: string;
  /** Só os aprendizados deste loop (consolidar). Sem valor: todos os loops. */
  loop?: string;
  sinal?: AbortSignal;
  aoAtividade?: (a: Atividade) => void;
  aoLog?: (texto: string) => void;
}

export interface ResultadoDeMemoria {
  criadas: string[];
  atualizadas: string[];
  resumo: string;
  /** As skills como ficaram, com os problemas de formato de cada uma. */
  skills: Skill[];
  custo: number;
}

const listaDeSkills = (skills: Skill[]) =>
  skills.length ? skills.map((s) => `- \`${s.arquivo}\` · **${s.nome}**: ${s.descricao || '(sem descrição)'}`).join('\n') : '- (nenhuma ainda)';

/** O texto que pede o AGENTS.md, para um projeto sem nenhum arquivo de instruções. */
const PEDIDO_DO_AGENTS = `
4. O projeto não tem instruções para agentes (nem \`AGENTS.md\`, \`CLAUDE.md\` ou
   \`.github/copilot-instructions.md\`). Crie também o \`AGENTS.md\` na raiz, curto
   (até umas 60 linhas), em português: o que o projeto é; os módulos e onde fica
   cada coisa; como rodar, testar e fazer o build; os padrões a seguir; e os
   padrões antigos que não devem ser copiados. Aponte para as skills em vez de
   repetir o conteúdo delas.
`;

/**
 * Onde a sessão de memória pode escrever: a pasta do agente (skills novas), as pastas onde
 * já existem skills (são atualizadas onde estão: trocar do Claude para o Copilot não pode
 * deixar as de .claude/skills intocáveis) e, quando pedido, o AGENTS.md.
 */
export function escritaPermitida(raiz: string, pasta: string, agentsMd = false): string {
  const pastas = [...new Set([pasta, ...listarSkills(raiz).map((s) => path.dirname(path.dirname(s.arquivo)))])];
  const itens = [...pastas.map((p) => `\`${p}\``), ...(agentsMd ? ['do `AGENTS.md`'] : [])];
  return itens.length > 1 ? `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}` : itens[0];
}

async function sessao(projeto: Projeto, tipo: 'skills' | 'consolidar', valores: Record<string, string>, o: OpcoesDeMemoria, agentsMd = false): Promise<ResultadoDeMemoria> {
  garantirAikit(projeto);
  const agente = o.agente ?? agentePadrao();
  const modelo = o.modelo ?? (modeloPreferido(agente) || undefined);
  const pasta = pastaDeSkillsDoAgente(agente);
  const agents = path.join(projeto.raiz, 'AGENTS.md');
  const tinhaAgents = fs.existsSync(agents);
  const antes = new Set(listarSkills(projeto.raiz).map((s) => s.arquivo));
  const fim = await sessaoDoAgente({
    agente,
    modelo,
    rotulo: tipo === 'skills' ? 'gerar-skills' : 'consolidar-memoria',
    passo: tipo,
    tarefa: tipo,
    prompt: montarPrompt(tipo, {
      PASTA_SKILLS: pasta,
      SKILLS: listaDeSkills(listarSkills(projeto.raiz)),
      PERMITIDO: escritaPermitida(projeto.raiz, pasta, agentsMd),
      AGENTS: agentsMd ? PEDIDO_DO_AGENTS : '',
      E_AGENTS: agentsMd ? ' e o AGENTS.md' : '',
      ...valores,
    }),
    raiz: projeto.raiz,
    pasta: path.join(projeto.aikit, 'memoria', 'sessoes'),
    esquema: ESQUEMA_MEMORIA,
    seguranca: lerConfig(projeto).seguranca,
    timeoutMs: 30 * 60_000,
    ociosoMs: 10 * 60_000,
    sinal: o.sinal,
    aoAtividade: o.aoAtividade,
    aoLog: o.aoLog,
  });
  if (!fim.ok) throw new Error(`a sessão do agente falhou: ${fim.erro}`);
  const r = respostaEstruturada<{ criadas?: string[]; atualizadas?: string[]; resumo?: string }>(fim.resultado);
  const skills = listarSkills(projeto.raiz);
  // o que existe no disco manda: a resposta do agente só complementa
  const criadas = skills.filter((s) => !antes.has(s.arquivo)).map((s) => s.arquivo);
  if (!tinhaAgents && fs.existsSync(agents)) criadas.push('AGENTS.md');
  return {
    criadas,
    atualizadas: (r?.atualizadas ?? []).filter((a) => !criadas.includes(a)),
    resumo: r?.resumo ?? '',
    skills,
    custo: fim.resultado?.custo ?? 0,
  };
}

/** Estuda o projeto e escreve skills de convenções (e o AGENTS.md, se o projeto não tiver instruções). */
export function gerarSkills(projeto: Projeto, o: OpcoesDeMemoria = {}): Promise<ResultadoDeMemoria> {
  return sessao(projeto, 'skills', {}, o, !contextoDoProjeto(projeto.raiz).instrucoes.length);
}

/** Os aprendizados dos loops, para consolidar. */
export function aprendizadosDosLoops(projeto: Projeto, loop?: string): { loop: string; arquivo: string; linhas: string[] }[] {
  return listarLoops(projeto)
    .filter((l) => !loop || l.nome === loop)
    .map((l) => {
      const c = caminhos(projeto, l.nome);
      return { loop: l.nome, arquivo: path.relative(projeto.raiz, arquivoDeAprendizados(c)), linhas: linhasDeAprendizado(c) };
    })
    .filter((a) => a.linhas.length);
}

/** Transforma os aprendizados dos loops em skills (novas ou atualizadas). */
export async function consolidarMemoria(projeto: Projeto, o: OpcoesDeMemoria = {}): Promise<ResultadoDeMemoria> {
  const fontes = aprendizadosDosLoops(projeto, o.loop);
  if (!fontes.length) throw new Error(o.loop ? `o loop "${o.loop}" não tem aprendizados` : 'nenhum loop tem aprendizados para consolidar');
  const texto = fontes.map((f) => `### ${f.loop} (\`${f.arquivo}\`)\n\n${f.linhas.join('\n')}`).join('\n\n');
  return sessao(projeto, 'consolidar', { APRENDIZADOS: texto }, o);
}

/** Confere se a pasta de skills existe (para a interface sugerir gerar). */
export const temSkills = (projeto: Projeto) => fs.existsSync(path.join(projeto.raiz, PASTA_DE_SKILLS)) && listarSkills(projeto.raiz).length > 0;
