/**
 * Skills do projeto: guias curtos de "como fazemos aqui" no formato aberto de
 * skills (uma pasta com `SKILL.md`, frontmatter com `name` e `description`).
 *
 * O Claude Code carrega `.claude/skills/` sozinho. Para os outros agentes, o
 * aikit põe a lista no prompt de sistema, com o caminho de cada uma.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { IdAgente } from '../agentes/agentes.js';

/** Onde procurar skills (a primeira é onde o aikit escreve, salvo com o Copilot). */
export const PASTAS_DE_SKILLS = ['.claude/skills', '.github/skills', '.agents/skills', '.codex/skills'];
export const PASTA_DE_SKILLS = PASTAS_DE_SKILLS[0];

/** Onde o aikit escreve as skills geradas: o Copilot lê `.github/skills`; os outros, `.claude/skills`. */
export const pastaDeSkillsDoAgente = (agente: IdAgente) => (agente === 'copilot' ? '.github/skills' : PASTA_DE_SKILLS);

/** Arquivos de instruções que os agentes leem sozinhos. */
export const ARQUIVOS_DE_INSTRUCOES = ['AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md'];

/** O contexto que o projeto oferece aos agentes. */
export function contextoDoProjeto(raiz: string): { instrucoes: string[]; readme: boolean; skills: number; vazio: boolean } {
  const instrucoes = ARQUIVOS_DE_INSTRUCOES.filter((a) => fs.existsSync(path.join(raiz, a)));
  let readme = false;
  try {
    // um README de poucas linhas (só o título, gerado pelo template) não conta
    readme = fs.readFileSync(path.join(raiz, 'README.md'), 'utf8').trim().length >= 300;
  } catch {
    /* sem README */
  }
  const skills = listarSkills(raiz).filter((s) => !s.problemas.length).length;
  return { instrucoes, readme, skills, vazio: !instrucoes.length && !readme && !skills };
}

export interface Skill {
  nome: string;
  descricao: string;
  /** Caminho do SKILL.md, relativo à raiz. */
  arquivo: string;
  /** O que está fora do formato (nome inválido, sem descrição…). */
  problemas: string[];
}

export const NOME_DE_SKILL = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Lê o frontmatter `---` simples (chave: valor numa linha). */
export function lerFrontmatter(texto: string): Record<string, string> {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(texto);
  if (!m) return {};
  const campos: Record<string, string> = {};
  for (const linha of m[1].split(/\r?\n/)) {
    const c = /^([A-Za-z_-]+):\s*(.*)$/.exec(linha);
    if (c) campos[c[1]] = c[2].trim().replace(/^["']|["']$/g, '');
  }
  return campos;
}

export function listarSkills(raiz: string): Skill[] {
  const skills: Skill[] = [];
  for (const pasta of PASTAS_DE_SKILLS) {
    let nomes: string[] = [];
    try {
      nomes = fs.readdirSync(path.join(raiz, pasta), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    } catch {
      continue;
    }
    for (const dir of nomes.sort()) {
      const arquivo = path.join(pasta, dir, 'SKILL.md');
      let texto: string;
      try {
        texto = fs.readFileSync(path.join(raiz, arquivo), 'utf8');
      } catch {
        continue;
      }
      const f = lerFrontmatter(texto);
      const problemas: string[] = [];
      if (!f.name) problemas.push('sem `name` no frontmatter');
      else if (!NOME_DE_SKILL.test(f.name) || f.name.length > 64) problemas.push('`name` precisa ser kebab-case, até 64 caracteres');
      else if (f.name !== dir) problemas.push(`\`name\` (${f.name}) diferente da pasta (${dir})`);
      if (!f.description) problemas.push('sem `description` no frontmatter');
      else if (f.description.length > 1024) problemas.push('`description` com mais de 1024 caracteres');
      skills.push({ nome: f.name || dir, descricao: f.description ?? '', arquivo, problemas });
    }
  }
  return skills;
}

/** A lista de skills para o prompt de sistema. */
export function skillsParaPrompt(raiz: string): string {
  const validas = listarSkills(raiz).filter((s) => !s.problemas.length);
  if (!validas.length) return '';
  return validas.map((s) => `- **${s.nome}** (\`${s.arquivo}\`): ${s.descricao}`).join('\n');
}
