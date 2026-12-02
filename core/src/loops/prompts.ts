import fs from 'node:fs';
import path from 'node:path';
import { estagiosDaEsteira, lerConfig, type Seguranca } from '../config.js';
import { aprendizadosParaPrompt, arquivoDeAprendizados } from '../memoria/aprendizados.js';
import { skillsParaPrompt } from '../memoria/skills.js';
import { abrirProjeto, PASTA_AIKIT, type Projeto, variosRepositorios } from '../projeto.js';
import type { CaminhosDoLoop } from './loops.js';
import type { Loop } from './tipos.js';

/** Pela pasta do aikit, e não pelo arquivo: o desktop empacota o core num bundle. */
const PASTA = path.join(PASTA_AIKIT, 'core', 'src', 'loops', 'prompts');

export type TipoDePrompt = 'sistema' | 'planejar' | 'propor' | 'tarefas' | 'antecipar' | 'aplicar' | 'corrigir' | 'recuperar' | 'revisar' | 'skills' | 'consolidar';

/** Preenche os marcadores {{NOME}} de um prompt. Marcador sem valor vira vazio. */
export function preencher(modelo: string, valores: Record<string, string | number | undefined>): string {
  return modelo.replace(/\{\{([A-Z_]+)\}\}/g, (_, chave: string) => String(valores[chave] ?? ''));
}

export function montarPrompt(tipo: TipoDePrompt, valores: Record<string, string | number | undefined>): string {
  return preencher(fs.readFileSync(path.join(PASTA, `${tipo}.md`), 'utf8'), valores).trim();
}

/** As verificações, para os prompts. As de esteira viram a lista das suítes que rodam. */
export function textoDasVerificacoes(loop: Loop, raiz?: string): string {
  if (!loop.config.verificacoes.length) return '- (este loop não tem verificações configuradas)';
  const config = raiz ? lerConfig(abrirProjeto(raiz)) : {};
  return loop.config.verificacoes
    .flatMap((v) => {
      if (!v.esteira) return [`- ${v.rotulo}: \`${v.comando}\` (na pasta \`${v.pasta}\`)`];
      const estagios = estagiosDaEsteira(config, v.esteira);
      if (!estagios.length) return [`- ${v.rotulo}: esteira de testes (${v.esteira.join(', ')})`];
      return estagios.flatMap((e) => [
        ...(e.antes ? [`- ${v.rotulo} › ${e.nome} (preparo): \`${e.antes}\``] : []),
        ...e.suites.map((s) => `- ${v.rotulo} › ${e.nome} › ${s.nome}: \`${s.comando}\` (na pasta \`${s.pasta ?? '.'}\`)`),
      ]);
    })
    .join('\n');
}

export const textoDoEscopo = (loop: Loop) =>
  loop.config.escopo.length ? loop.config.escopo.map((p) => `\`${p}\``).join(', ') : 'qualquer pasta do repositório';

/** Numa pasta com vários repositórios, o aviso para o agente (vazio num projeto comum). */
export function textoDosRepositorios(projeto: Projeto): string {
  if (!variosRepositorios(projeto)) return '';
  const lista = projeto.repositorios.map((r) => `\`${r}/\``).join(', ');
  return `\n\n**Esta pasta junta ${projeto.repositorios.length} repositórios git independentes: ${lista}.** Cada um tem a sua branch e os seus commits (o aikit commita em cada um o que mudou nele). Uma mudança que atravessa repositórios (por exemplo, um endpoint no backend e a tela que o consome no frontend) é normal: mantenha os contratos entre eles coerentes e rode os comandos de cada um dentro da pasta dele.`;
}

/** Prompt de sistema de todas as sessões do loop. */
export function sistema(loop: Loop, c: CaminhosDoLoop): string {
  return montarPrompt('sistema', {
    LOOP: loop.nome,
    TITULO: loop.titulo,
    PASTA_LOOP: path.relative(c.raiz, c.pasta),
    ESCOPO: textoDoEscopo(loop),
    REGRAS: loop.config.regras.trim() || '(nenhuma regra específica)',
    FORA_DO_ESCOPO: loop.config.foraDoEscopo.trim() || '(nada declarado)',
    VERIFICACOES: textoDasVerificacoes(loop, c.raiz),
    SEGURANCA: textoDaSeguranca(lerConfig(abrirProjeto(c.raiz)).seguranca),
    APRENDIZADOS: path.relative(c.raiz, arquivoDeAprendizados(c)),
    MEMORIA: textoDaMemoria(c),
    REPOSITORIOS: textoDosRepositorios(abrirProjeto(c.raiz)),
  });
}

/** Skills do projeto e aprendizados do loop, para o prompt de sistema. */
export function textoDaMemoria(c: CaminhosDoLoop): string {
  const skills = skillsParaPrompt(c.raiz);
  const aprendizados = aprendizadosParaPrompt(c);
  const partes: string[] = [];
  partes.push(
    skills
      ? `Skills do projeto (guias de "como fazemos aqui"). **Leia o SKILL.md de uma skill antes de mexer no assunto dela:**\n\n${skills}`
      : 'O projeto ainda não tem skills.',
  );
  partes.push(
    aprendizados
      ? `Aprendizados das sessões anteriores deste loop (\`${path.relative(c.raiz, arquivoDeAprendizados(c))}\`). Leve em conta:\n\n${aprendizados}`
      : 'Ainda não há aprendizados registrados neste loop.',
  );
  return partes.join('\n\n');
}

/** Os bloqueios do projeto (.aikit/config.json → seguranca), para o prompt de sistema. */
export function textoDaSeguranca(s: Seguranca | undefined): string {
  if (!s) return '';
  const linhas = [
    ...(s.comandos?.length ? [`- Comandos proibidos neste projeto: ${s.comandos.map((c) => `\`${c}\``).join(', ')}.`] : []),
    ...(s.arquivos?.length ? [`- Arquivos que você não pode ler nem alterar: ${s.arquivos.map((a) => `\`${a}\``).join(', ')}.`] : []),
    ...(s.urls?.length ? [`- Endereços que você não pode acessar (nem por comando): ${s.urls.map((u) => `\`${u}\``).join(', ')}.`] : []),
  ];
  return linhas.join('\n');
}

const texto = { type: 'string' } as const;

export const ESQUEMA_PLANO = {
  type: 'object',
  required: ['titulo', 'fases', 'escopo', 'prefixoCommit', 'verificacoes'],
  properties: {
    titulo: texto,
    regras: texto,
    foraDoEscopo: texto,
    escopo: { type: 'array', items: texto },
    prefixoCommit: texto,
    verificacoes: {
      type: 'array',
      items: {
        type: 'object',
        required: ['rotulo', 'comando'],
        properties: { rotulo: texto, comando: texto, pasta: texto, esteira: { type: 'array', items: { type: 'string', enum: ['unitario', 'funcional', 'integrado'] } } },
      },
    },
    fases: {
      type: 'array',
      items: {
        type: 'object',
        required: ['nome', 'etapas'],
        properties: {
          nome: texto,
          etapas: {
            type: 'array',
            items: {
              type: 'object',
              required: ['titulo', 'assunto', 'descricao'],
              properties: { titulo: texto, assunto: texto, descricao: texto },
            },
          },
        },
      },
    },
  },
};

export const ESQUEMA_REVISAO = {
  type: 'object',
  required: ['aprovado', 'resumo', 'problemas', 'tarefasNovas', 'evidencias'],
  properties: {
    aprovado: { type: 'boolean' },
    resumo: texto,
    problemas: { type: 'array', items: texto },
    tarefasNovas: { type: 'array', items: texto },
    evidencias: {
      type: 'array',
      items: {
        type: 'object',
        required: ['criterio', 'arquivo', 'teste'],
        properties: { criterio: texto, arquivo: texto, teste: texto },
      },
    },
  },
};

export const ESQUEMA_PROPOSTA = {
  type: 'object',
  required: ['titulo', 'comparacao'],
  properties: { titulo: texto, comparacao: texto },
};

export const ESQUEMA_RECUPERACAO = {
  type: 'object',
  required: ['resolvido', 'causa', 'oQueFez', 'precisaPessoa', 'oQueFazer'],
  properties: {
    resolvido: { type: 'boolean' },
    causa: texto,
    oQueFez: texto,
    precisaPessoa: { type: 'boolean' },
    oQueFazer: texto,
  },
};
