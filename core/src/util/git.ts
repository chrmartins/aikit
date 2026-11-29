import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Saida {
  ok: boolean;
  saida: string;
  erro: string;
}

export function git(raiz: string, args: string[]): Saida {
  const r = spawnSync('git', args, { cwd: raiz, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  return { ok: r.status === 0, saida: (r.stdout ?? '').trim(), erro: (r.stderr ?? '').trim() || String(r.error ?? '') };
}

export const ehRepositorio = (pasta: string) => git(pasta, ['rev-parse', '--is-inside-work-tree']).saida === 'true';

export function raizDoRepositorio(pasta: string): string | undefined {
  const r = git(pasta, ['rev-parse', '--show-toplevel']);
  return r.ok && r.saida ? r.saida : undefined;
}

/** O repositório já tem commits (um `git init` recém-feito não tem). */
export const temCommits = (raiz: string) => git(raiz, ['rev-parse', '--verify', '--quiet', 'HEAD']).ok;

const NAO_E_PROJETO = new Set(['node_modules', '.aikit', '.git', 'dist', 'build', 'target', 'vendor']);

/** As subpastas de primeiro nível que são repositórios git próprios (têm `.git`), em ordem alfabética. */
export function repositoriosInternos(pasta: string): string[] {
  try {
    return readdirSync(pasta, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !NAO_E_PROJETO.has(d.name) && existsSync(join(pasta, d.name, '.git')))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
}

export const branchAtual = (raiz: string) => git(raiz, ['rev-parse', '--abbrev-ref', 'HEAD']).saida || '–';
export const head = (raiz: string) => git(raiz, ['rev-parse', 'HEAD']).saida;
export const curto = (hash: string | undefined) => (hash ?? '').slice(0, 7);
export const usuario = (raiz: string) => git(raiz, ['config', 'user.name']).saida || process.env.USER || 'alguém';

/** Linhas do `git status --short` restritas aos caminhos. */
export function status(raiz: string, caminhos: string[] = []): string[] {
  const r = git(raiz, ['status', '--short', '--', ...caminhos]);
  return r.saida ? r.saida.split('\n') : [];
}

/**
 * `git add -A` + `git commit` só com estes caminhos. Devolve o hash e os
 * arquivos, ou null quando não há nada para commitar.
 */
export function commitarCaminhos(
  raiz: string,
  mensagem: string,
  caminhos: string[],
): { hash: string; arquivos: string[] } | null {
  const preparados = prepararCommit(raiz, caminhos);
  if (!preparados.length) return null;
  return finalizarCommit(raiz, mensagem, caminhos, preparados);
}

/**
 * `git add -A` dos caminhos e a checagem de segredos. Devolve os arquivos no índice
 * (vazio: nada a commitar). Com segredo, tira tudo do índice e lança SegredoNoCommit.
 */
export function prepararCommit(raiz: string, caminhos: string[]): string[] {
  const add = git(raiz, ['add', '-A', '--', ...caminhos]);
  if (!add.ok) throw new Error(`git add falhou: ${add.erro}`);
  const preparados = git(raiz, ['diff', '--cached', '--name-only', '--', ...caminhos]).saida;
  if (!preparados) return [];
  // um segredo commitado fica no histórico: confere antes e, se achar, tira tudo do índice
  const achados = segredosPreparados(raiz, caminhos);
  if (achados.length) {
    desfazerPreparo(raiz, caminhos);
    throw new SegredoNoCommit(achados);
  }
  return preparados.split('\n');
}

export const desfazerPreparo = (raiz: string, caminhos: string[]) => git(raiz, ['reset', '-q', '--', ...caminhos]);

export function finalizarCommit(raiz: string, mensagem: string, caminhos: string[], preparados: string[]): { hash: string; arquivos: string[] } {
  const commit = git(raiz, ['commit', '-q', '-m', mensagem, '--', ...caminhos]);
  if (!commit.ok) throw new Error(`git commit falhou: ${commit.erro || commit.saida}`);
  return { hash: head(raiz), arquivos: preparados };
}

/** Commits desde `base` (ou os últimos `max`), uma linha cada: hash curto + assunto. */
export function commitsDesde(raiz: string, base: string | undefined, max = 20): string[] {
  const intervalo = base ? [`${base}..HEAD`] : [`-${max}`];
  const r = git(raiz, ['log', '--format=%h %s', ...intervalo, `-n${max}`]);
  return r.ok && r.saida ? r.saida.split('\n') : [];
}

// ─── o que mudou numa etapa ──────────────────────────────────────────────────

/** Os caminhos de um pathspec: o escopo (vazio = tudo) menos as pastas excluídas. */
const pathspec = (caminhos: string[], excluir: string[] = []) => ['--', ...(caminhos.length ? caminhos : ['.']), ...excluir.map((e) => `:(exclude)${e}`)];

/** Arquivos que mudaram desde `base` (commits, índice e área de trabalho), mais os novos ainda não versionados. */
export function arquivosMudadosDesde(raiz: string, base: string, caminhos: string[], excluir: string[] = []): string[] {
  const alterados = base ? git(raiz, ['diff', '--name-only', base, ...pathspec(caminhos, excluir)]).saida : '';
  const novos = git(raiz, ['ls-files', '--others', '--exclude-standard', ...pathspec(caminhos, excluir)]).saida;
  return [...new Set(`${alterados}\n${novos}`.split('\n').filter(Boolean))];
}

/** As linhas adicionadas desde `base` (com o arquivo de cada uma), mais o conteúdo dos arquivos novos. */
export function linhasAdicionadasDesde(raiz: string, base: string, caminhos: string[], excluir: string[] = []): { arquivo: string; linha: string }[] {
  const saida: { arquivo: string; linha: string }[] = [];
  if (base) {
    let arquivo = '';
    for (const l of git(raiz, ['diff', '-U0', '--no-color', base, ...pathspec(caminhos, excluir)]).saida.split('\n')) {
      if (l.startsWith('+++ ')) arquivo = l.replace(/^\+\+\+ (b\/)?/, '');
      else if (l.startsWith('+') && !l.startsWith('+++')) saida.push({ arquivo, linha: l.slice(1) });
    }
  }
  for (const novo of git(raiz, ['ls-files', '--others', '--exclude-standard', ...pathspec(caminhos, excluir)]).saida.split('\n').filter(Boolean)) {
    const r = spawnSync('git', ['show', `:${novo}`], { cwd: raiz, encoding: 'utf8' });
    const texto = r.status === 0 ? r.stdout : lerSeTexto(raiz, novo);
    for (const linha of texto.split('\n')) saida.push({ arquivo: novo, linha });
  }
  return saida;
}

function lerSeTexto(raiz: string, arquivo: string): string {
  try {
    const conteudo = readFileSync(join(raiz, arquivo));
    return conteudo.length < 512 * 1024 && !conteudo.includes(0) ? conteudo.toString('utf8') : '';
  } catch {
    return '';
  }
}

/** Todos os arquivos do escopo: versionados e novos (sem os ignorados). */
export function arquivosDoEscopo(raiz: string, caminhos: string[], excluir: string[] = []): string[] {
  const versionados = git(raiz, ['ls-files', ...pathspec(caminhos, excluir)]).saida;
  const novos = git(raiz, ['ls-files', '--others', '--exclude-standard', ...pathspec(caminhos, excluir)]).saida;
  const existentes = `${versionados}\n${novos}`.split('\n').filter(Boolean);
  return [...new Set(existentes)].filter((a) => existsSync(join(raiz, a)));
}

/** Arquivos de teste das linguagens mais comuns (JS/TS, Java/Kotlin, Python, Go, Ruby, C#, PHP). */
export const ARQUIVO_DE_TESTE =
  /(^|\/)(__tests__|tests?|spec|e2e)\/|\.(test|spec|e2e)\.[cm]?[jt]sx?$|_test\.(go|py|rb|exs)$|(^|\/)test_[^/]+\.py$|(Tests?|IT|Spec)\.(java|kt|kts|cs|groovy|scala|php)$/i;

/** Marcas de teste desativado ou isolado: o jeito errado de fazer a verificação passar. */
export const TESTE_DESATIVADO =
  /\b(?:it|test|describe|context)\.(?:skip|only|todo)\s*\(|\b(?:xit|xdescribe|xtest|fit|fdescribe)\s*\(|@Disabled\b|@Ignore\b|@pytest\.mark\.skip|\bt\.Skip\(|\[Ignore\]|\[Fact\(Skip\s*=|\bpending\s*\(|\bskip\s*:\s*true\b/;

// ─── branch do loop ──────────────────────────────────────────────────────────

/**
 * Deixa o repositório na branch do loop: cria a partir da atual ou troca para a
 * que já existe. As mudanças não commitadas vão junto; se o git recusar, devolve o erro.
 */
export function irParaBranch(raiz: string, branch: string): { trocou: boolean; criou: boolean; erro?: string } {
  if (branchAtual(raiz) === branch) return { trocou: false, criou: false };
  const existe = git(raiz, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).ok;
  const r = existe ? git(raiz, ['checkout', '-q', branch]) : git(raiz, ['checkout', '-q', '-b', branch]);
  return r.ok ? { trocou: true, criou: !existe } : { trocou: false, criou: false, erro: r.erro || r.saida };
}

// ─── segredos ────────────────────────────────────────────────────────────────

/** Arquivos que não deveriam ir para o git (o .env.example e afins passam). */
export const ARQUIVO_SECRETO = /(^|\/)(\.env(\.(local|development|production|prod|staging|test))?|id_(rsa|dsa|ecdsa|ed25519)|credentials\.json|secrets?\.(json|ya?ml)|[^/]+\.(pem|p12|pfx|key|keystore|jks))$/i;

const SEGREDOS: { nome: string; padrao: RegExp }[] = [
  { nome: 'chave privada', padrao: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/ },
  { nome: 'chave de acesso da AWS', padrao: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { nome: 'token do GitHub', padrao: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/ },
  { nome: 'chave de API (sk-…)', padrao: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{32,}\b/ },
  { nome: 'token do Slack', padrao: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { nome: 'chave do Google', padrao: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { nome: 'chave do Stripe', padrao: /\b(?:sk|rk)_live_[0-9A-Za-z]{20,}\b/ },
];

export class SegredoNoCommit extends Error {
  constructor(readonly achados: string[]) {
    super(`possível segredo no commit: ${achados.slice(0, 5).join('; ')}`);
  }
}

/** Segredos nos arquivos e nas linhas que estão no índice. */
export function segredosPreparados(raiz: string, caminhos: string[]): string[] {
  const achados: string[] = [];
  const arquivos = git(raiz, ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '--', ...caminhos]).saida.split('\n').filter(Boolean);
  for (const a of arquivos) if (ARQUIVO_SECRETO.test(a)) achados.push(`${a} (arquivo que não deve ser versionado)`);
  let arquivo = '';
  for (const l of git(raiz, ['diff', '--cached', '-U0', '--no-color', '--', ...caminhos]).saida.split('\n')) {
    if (l.startsWith('+++ ')) arquivo = l.replace(/^\+\+\+ (b\/)?/, '');
    else if (l.startsWith('+') && !l.startsWith('+++'))
      for (const s of SEGREDOS) if (s.padrao.test(l) && !achados.some((x) => x.startsWith(`${arquivo}: ${s.nome}`))) achados.push(`${arquivo}: ${s.nome}`);
  }
  return achados;
}
