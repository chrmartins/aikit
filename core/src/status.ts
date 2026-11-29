import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { agentePadrao, detectarAgentes, modeloPreferido } from './agentes/preferencias.js';
import { arquivoDeConfig, lerConfig } from './config.js';
import { NODE, type Projeto, variosRepositorios } from './projeto.js';
import { branchDoProjeto } from './repositorios.js';
import { noPath } from './util/processo.js';

export interface Checagem {
  nome: string;
  ok: boolean;
  aviso?: boolean;
  detalhe: string;
}

/** O aikit roda arquivos .ts direto no Node: precisa do 22.18 ou mais novo. */
function nodeAtual(): Checagem {
  // dentro do Electron, o que importa é o node do PATH, que roda o CLI e o vigia
  let versao = process.version;
  if (process.versions.electron) {
    const r = spawnSync(NODE, ['--version'], { encoding: 'utf8' });
    if (r.status !== 0) return { nome: 'node', ok: false, detalhe: 'não encontrado no PATH (o vigia e o CLI rodam nele)' };
    versao = r.stdout.trim();
  }
  const [maior, menor] = versao.replace(/^v/, '').split('.').map(Number);
  const ok = maior > 22 || (maior === 22 && menor >= 18);
  return { nome: 'node', ok, detalhe: ok ? versao : `${versao}: o aikit precisa do Node 22.18 ou mais novo` };
}

function esteira(projeto: Projeto): Checagem {
  const estagios = lerConfig(projeto).esteira?.estagios ?? [];
  return {
    nome: 'esteira de testes',
    ok: estagios.length > 0,
    aviso: !estagios.length,
    detalhe: estagios.length ? estagios.map((e) => `${e.nome} (${e.suites.length})`).join(' → ') : 'sem estágios (configure em .aikit/config.json)',
  };
}

export function checarAmbiente(projeto: Projeto): Checagem[] {
  const ferramenta = (cmd: string, obrigatoria: boolean, para: string): Checagem => {
    const onde = noPath(cmd);
    return { nome: cmd, ok: !!onde, aviso: !onde && !obrigatoria, detalhe: onde ?? `não encontrado no PATH (${para})` };
  };
  const preferido = agentePadrao();
  const agentes: Checagem[] = detectarAgentes(true).map((a) => ({
    nome: a.nome,
    ok: a.instalado,
    // basta um agente instalado: os outros são opcionais
    aviso: !a.instalado,
    detalhe: a.instalado
      ? `${a.versao ?? a.onde}${a.id === preferido ? ` · preferido${modeloPreferido(a.id) ? ` · modelo ${modeloPreferido(a.id)}` : ''}` : ''}`
      : `não instalado (${a.instalar})`,
  }));
  if (!agentes.some((a) => a.ok)) agentes.forEach((a) => (a.aviso = false));
  return [
    ...agentes,
    ferramenta('git', true, 'commits dos loops'),
    nodeAtual(),
    {
      nome: variosRepositorios(projeto) ? 'repositórios git' : 'repositório git',
      ok: projeto.git,
      aviso: !projeto.git,
      detalhe: !projeto.git
        ? `${projeto.raiz} não é um repositório (os loops entregam sem commit)`
        : variosRepositorios(projeto)
          ? `${projeto.repositorios.length} na pasta (${projeto.repositorios.join(', ')}) · ${branchDoProjeto(projeto)}: cada loop cria a branch e commita em cada um`
          : `${projeto.raiz} · ${branchDoProjeto(projeto)}`,
    },
    {
      nome: '.aikit/config.json',
      ok: fs.existsSync(arquivoDeConfig(projeto)),
      aviso: !fs.existsSync(arquivoDeConfig(projeto)),
      detalhe: fs.existsSync(arquivoDeConfig(projeto)) ? 'config encontrado' : 'ausente (aikit init detecta os testes e cria)',
    },
    esteira(projeto),
  ];
}
