/**
 * Detecta como um projeto existente roda os testes, para sugerir a esteira do
 * .aikit/config.json. Olha a raiz e as pastas do primeiro nível (monorepos e
 * repositórios com backend e frontend lado a lado).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { ConfigAikit, EstagioDeTeste, SuiteDeTeste } from './config.js';
import type { Projeto } from './projeto.js';
import { lerJson } from './util/arquivos.js';

export interface Deteccao {
  /** Pasta relativa à raiz ("." = a raiz). */
  pasta: string;
  /** O que foi reconhecido (ex.: "Node (pnpm)", "Java (Maven)"). */
  stack: string;
  unitarios?: string;
  funcionais?: string;
}

const existe = (...partes: string[]) => fs.existsSync(path.join(...partes));
const IGNORAR = new Set(['node_modules', '.git', '.aikit', 'dist', 'build', 'target', 'out', 'coverage', 'vendor', '.venv', 'venv']);

function gerenciadorNode(dir: string): 'pnpm' | 'yarn' | 'npm' {
  if (existe(dir, 'pnpm-lock.yaml')) return 'pnpm';
  if (existe(dir, 'yarn.lock')) return 'yarn';
  return 'npm';
}

/** O que dá para reconhecer numa pasta (só ela, sem descer). */
export function detectarPasta(raiz: string, pasta: string): Deteccao | undefined {
  const dir = path.join(raiz, pasta);
  const pkg = lerJson<{ scripts?: Record<string, string> }>(path.join(dir, 'package.json'));
  if (pkg) {
    const g = gerenciadorNode(dir);
    const rodar = (script: string) => (g === 'npm' ? (script === 'test' ? 'npm test' : `npm run ${script}`) : `${g} ${script === 'test' ? 'test' : `run ${script}`}`);
    const s = pkg.scripts ?? {};
    const funcional = ['test:e2e', 'e2e', 'test:functional', 'test:funcional', 'test:integration'].find((k) => s[k]);
    // o "test" padrão do npm init ("no test specified") não conta
    const temTeste = s.test && !/no test specified/.test(s.test);
    if (temTeste || funcional)
      return { pasta, stack: `Node (${g})`, unitarios: temTeste ? rodar('test') : undefined, funcionais: funcional ? rodar(funcional) : undefined };
  }
  if (existe(dir, 'pom.xml')) return { pasta, stack: 'Java (Maven)', unitarios: existe(dir, 'mvnw') ? './mvnw -q test' : 'mvn -q test' };
  if (existe(dir, 'build.gradle') || existe(dir, 'build.gradle.kts'))
    return { pasta, stack: 'JVM (Gradle)', unitarios: existe(dir, 'gradlew') ? './gradlew test' : 'gradle test' };
  if (existe(dir, 'pyproject.toml') || existe(dir, 'pytest.ini') || existe(dir, 'setup.py') || existe(dir, 'requirements.txt'))
    return { pasta, stack: 'Python (pytest)', unitarios: 'pytest -q' };
  if (existe(dir, 'go.mod')) return { pasta, stack: 'Go', unitarios: 'go test ./...' };
  if (existe(dir, 'Cargo.toml')) return { pasta, stack: 'Rust (Cargo)', unitarios: 'cargo test' };
  if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.endsWith('.csproj') || f.endsWith('.sln'))) return { pasta, stack: '.NET', unitarios: 'dotnet test' };
  return undefined;
}

/** O que dá para reconhecer na raiz e, se ela não tiver nada, nas pastas do primeiro nível. */
export function detectarProjeto(raiz: string): Deteccao[] {
  const naRaiz = detectarPasta(raiz, '.');
  if (naRaiz) return [naRaiz];
  let pastas: string[] = [];
  try {
    pastas = fs
      .readdirSync(raiz, { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !IGNORAR.has(d.name))
      .map((d) => d.name)
      .sort();
  } catch {
    return [];
  }
  return pastas.map((p) => detectarPasta(raiz, p)).filter((d): d is Deteccao => !!d);
}

const idDe = (pasta: string, sufixo = '') => `${pasta === '.' ? 'projeto' : pasta.replace(/[^\w-]+/g, '-')}${sufixo}`;

/** A esteira sugerida para o que foi detectado (vazia se nada foi reconhecido). */
export function esteiraSugerida(deteccoes: Deteccao[]): ConfigAikit['esteira'] | undefined {
  const unitarias: SuiteDeTeste[] = deteccoes
    .filter((d) => d.unitarios)
    .map((d) => ({ id: idDe(d.pasta), nome: d.pasta === '.' ? d.stack : `${d.pasta} (${d.stack})`, comando: d.unitarios!, pasta: d.pasta }));
  const funcionais: SuiteDeTeste[] = deteccoes
    .filter((d) => d.funcionais)
    .map((d) => ({ id: idDe(d.pasta, '-e2e'), nome: d.pasta === '.' ? 'e2e' : `${d.pasta} e2e`, comando: d.funcionais!, pasta: d.pasta }));
  const estagios: EstagioDeTeste[] = [];
  if (unitarias.length) estagios.push({ id: 'unitarios', nome: 'Unitários', tipo: 'unitario', paralelo: unitarias.length > 1, suites: unitarias });
  if (funcionais.length) estagios.push({ id: 'funcionais', nome: 'Funcionais', tipo: 'funcional', suites: funcionais });
  return estagios.length ? { estagios } : undefined;
}

/** A configuração sugerida para um projeto existente. */
export function configSugerida(projeto: Projeto): { config: ConfigAikit; deteccoes: Deteccao[] } {
  const deteccoes = detectarProjeto(projeto.raiz);
  const esteira = esteiraSugerida(deteccoes);
  return { config: esteira ? { esteira } : {}, deteccoes };
}
