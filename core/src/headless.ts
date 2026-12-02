/** Os comandos sem tela: para scripts, CI e para o próprio vigia. */
import path from 'node:path';
import { type Argumentos, texto } from './args.js';
import { agenteFalso, anteriorComparavel, avaliar, comparar, listarCenarios, listarRelatorios, relatorioEmMarkdown } from './avaliacao/avaliacao.js';
import { criarConfigDoProjeto, lerConfig, lerTipos } from './config.js';
import { executarEsteira, listarExecucoes } from './esteira/execucao.js';
import { aprendizadosDosLoops, consolidarMemoria, gerarSkills, type ResultadoDeMemoria } from './memoria/geracao.js';
import { contextoDoProjeto, listarSkills } from './memoria/skills.js';
import { AGENTES, ehIdDeAgente, IDS_DE_AGENTE, type IdAgente } from './agentes/agentes.js';
import { agentePadrao, definirCotacao, definirPrecoDoToken, detectarAgentes, lerPreferencias, preferir } from './agentes/preferencias.js';
import { ajustarGarantias, aprovar, alternarPausa, definirOrcamento, descartar, type Garantias, iniciar, parar, trocarAgente } from './loops/controle.js';
import { editarPlano, type OperacaoDoPlano, travaDaEtapa } from './loops/edicao.js';
import { aprovarFase, pedirAjustes, textoDaAprovacao } from './loops/fases.js';
import { lerLimite, limitesDoOrcamento, limitesSemMedida } from './loops/orcamento.js';
import type { Orcamento } from './loops/tipos.js';
import { caminhos, criarDeSpecs, entregues, etapas, lerEventos, lerLoop, listarLoops, ordenarPorStatus, statusEfetivo } from './loops/loops.js';
import { planejarLoop } from './loops/planejador.js';
import { executarVigia } from './loops/vigia.js';
import { abrirProjeto, VERSAO } from './projeto.js';
import { checarAmbiente } from './status.js';
import { duracao, gasto, hora, usd } from './util/formato.js';
import { esperar } from './util/processo.js';

const AJUDA = `aikit ${VERSAO} · desenvolvimento por loops de IA em grafo e esteira de testes

Sem argumentos abre a interface (Ink). Comandos sem tela:

  aikit init                                  cria .aikit/config.json (detecta a esteira de testes do projeto)
  aikit status                                confere ferramentas, agentes e configuração
  aikit agente                                agentes instalados e o preferido desta máquina
  aikit agente --usar=codex [--modelo=…]      escolhe o agente (e o modelo) preferido desta máquina
  aikit loops                                 lista os loops
  aikit loops:new --nome=x --objetivo="…"     planeja um loop novo (rascunho) [--agente=claude|codex|copilot] [--modelo=…]
  aikit loops:new --nome=x --specs=pasta      cria um loop de specs prontas
  aikit loops:approve --loop=x                aprova o rascunho
  aikit loops:start --loop=x                  inicia/continua em segundo plano
  aikit loops:status --loop=x                 resumo do loop
  aikit loops:log --loop=x [--seguir]         log do loop
  aikit loops:pause --loop=x                  pausa ao fim do passo (de novo: cancela)
  aikit loops:stop --loop=x                   para agora
  aikit loops:discard --loop=x                descarta um rascunho
  aikit loops:agente --loop=x --agente=… [--modelo=…]   troca o agente de um loop parado
  aikit loops:garantias --loop=x [--revisar=sim|nao] [--exigir-testes=sim|nao] [--branch-propria=sim|nao] [--aprovar-fases=sim|nao]
                                              (loops:new também aceita --sem-revisao, --exigir-testes, --sem-branch e --aprovar-fases=nao)
  aikit loops:plano --loop=x                  o plano com o número de cada fase e etapa (🔒 = travada)
  aikit loops:etapa:incluir --loop=x --fase=N --titulo="…" [--descricao="…"] [--posicao=P]
  aikit loops:etapa:editar --loop=x --etapa=N [--titulo="…"] [--descricao="…"]
  aikit loops:etapa:remover --loop=x --etapa=N
  aikit loops:etapa:mover --loop=x --etapa=N --fase=F [--posicao=P]
  aikit loops:fase:incluir --loop=x --nome="…" [--depois=F]
  aikit loops:fase:renomear --loop=x --fase=F --nome="…"
  aikit loops:fase:remover --loop=x --fase=F   (edita só etapas pendentes, com o loop parado)
  aikit loops:aprovar-fase --loop=x [--continuar]   aprova a fase entregue (com --continuar, já segue o loop)
  aikit loops:ajustes --loop=x --texto="…"    pede ajustes na fase: vira uma etapa nova no fim dela
  aikit loops:orcamento --loop=x [--custo=30] [--horas=4] [--tokens=2000000] [--premium=300]
                                              limites do loop (0 remove; loops:new aceita os mesmos)
  aikit testes [--tipos=unitario,funcional]   roda a esteira de testes (todos os tipos sem --tipos)
  aikit testes:historico                      últimas execuções da esteira
  aikit memoria                               skills do projeto e aprendizados dos loops
  aikit avaliar:cenarios                      os cenários de referência (do aikit e de .aikit/cenarios/)
  aikit avaliar [--cenario=a,b] [--agente=…] [--modelo=…] [--repeticoes=N] [--manter] [--confirmar]
                                              roda os cenários e mede (agente real exige --confirmar: gasta tokens)
  aikit avaliar:relatorios                    as avaliações já feitas
  aikit avaliar:comparar [--antes=id] [--depois=id]   compara duas avaliações (padrão: as duas últimas)
  aikit agente:preco --agente=copilot --valor=3   preço do token ($ por 1 milhão de tokens; 0 remove): o gasto
                                              em tokens mostra também uma estimativa em $
  aikit cotacao --valor=5.50                  cotação do dólar (R$ por US$ 1; 0 remove): o gasto aparece em reais
  aikit memoria:gerar [--agente=…]            o agente estuda o projeto e escreve as skills (.claude/skills;
                                              .github/skills com o Copilot) e o AGENTS.md, se faltar
  aikit memoria:consolidar [--loop=x]         transforma os aprendizados dos loops em skills
  aikit vigia <nome>                          (interno) executa o loop

Variáveis: AIKIT_RAIZ (raiz do projeto), AIKIT_CLAUDE / AIKIT_CODEX / AIKIT_COPILOT (executável de cada agente),
AIKIT_PREFERENCIAS (arquivo de preferências da máquina), AIKIT_NODE (node dos processos filhos).`;

/** Lê --agente; sem ele, undefined (vale o preferido da máquina). */
function agenteDe(a: Argumentos, chave = 'agente'): IdAgente | undefined {
  const v = texto(a.opcoes[chave]);
  if (v === undefined) return undefined;
  if (!ehIdDeAgente(v)) throw new Error(`agente desconhecido: ${v} (use ${IDS_DE_AGENTE.join(', ')})`);
  return v;
}

const simNao = (v: string | true | undefined): boolean | undefined =>
  v === undefined ? undefined : v === true || /^(sim|s|true|1|yes|y)$/i.test(String(v)) ? true : /^(nao|não|n|false|0|no)$/i.test(String(v)) ? false : undefined;

/** As garantias pedidas na linha de comando (só as informadas). */
function garantiasDe(a: Argumentos): Garantias {
  return {
    revisar: a.opcoes['sem-revisao'] ? false : simNao(a.opcoes.revisar),
    exigirTestes: simNao(a.opcoes['exigir-testes']),
    branchPropria: a.opcoes['sem-branch'] ? false : simNao(a.opcoes['branch-propria']),
    aprovarFases: simNao(a.opcoes['aprovar-fases']),
  };
}

const temGarantias = (g: Garantias) => Object.values(g).some((v) => v !== undefined);

/** Os limites pedidos (--custo, --horas, --tokens, --premium): número define, 0 remove. */
function orcamentoDe(a: Argumentos): Partial<Record<keyof Orcamento, number | null>> {
  const r: Partial<Record<keyof Orcamento, number | null>> = {};
  for (const k of ['custo', 'horas', 'tokens', 'premium'] as const) {
    const v = texto(a.opcoes[k]);
    if (v !== undefined) r[k] = lerLimite(v) ?? null;
  }
  return r;
}

function descreverOrcamento(projeto: ReturnType<typeof abrirProjeto>, nome: string): string[] {
  const loop = lerLoop(projeto, nome)!;
  const limites = limitesDoOrcamento(loop);
  const linhas = limites.length
    ? limites.map((l) => `orçamento · ${l.nome}: ${l.texto} (${Math.round(l.fracao * 100)}%)`)
    : ['orçamento: sem limites'];
  const semMedida = limitesSemMedida(loop.config.orcamento, loop.config.agente ?? 'claude');
  if (semMedida.length) linhas.push(`atenção: o agente deste loop não informa ${semMedida.join(', ')}; esse limite nunca será atingido`);
  return linhas;
}

function escolherLoop(a: Argumentos): string {
  const projeto = abrirProjeto();
  const nome = texto(a.opcoes.loop) ?? a.posicionais[0];
  if (nome) return nome;
  const loops = listarLoops(projeto);
  if (loops.length === 1) return loops[0].nome;
  throw new Error(loops.length ? `qual loop? use --loop=<nome> (${loops.map((l) => l.nome).join(', ')})` : 'nenhum loop criado');
}

/** Devolve o código de saída, ou undefined se o comando não é sem tela. */
export async function executarSemTela(a: Argumentos): Promise<number | undefined> {
  const projeto = abrirProjeto();
  const saida = (t: string) => process.stdout.write(`${t}\n`);
  if (a.opcoes.help) return saida(AJUDA), 0;
  if (a.opcoes.version) return saida(VERSAO), 0;
  switch (a.comando) {
    case undefined:
      return undefined;
    case 'vigia': {
      const final = await executarVigia(projeto, a.posicionais[0] ?? '');
      return final === 'falhou' ? 1 : 0;
    }
    case 'init':
      saida((await criarConfigDoProjeto(projeto)).descricao);
      return 0;
    case 'status': {
      for (const c of checarAmbiente(projeto)) saida(`${c.ok ? '✔' : c.aviso ? '!' : '✖'} ${c.nome.padEnd(22)} ${c.detalhe}`);
      return 0;
    }
    case 'loops': {
      const loops = ordenarPorStatus(projeto, listarLoops(projeto));
      if (!loops.length) saida('nenhum loop. Crie um com: aikit loops:new --nome=x --objetivo="…"');
      for (const l of loops)
        saida(
          `${l.nome.padEnd(24)} ${statusEfetivo(projeto, l).padEnd(13)} ${`${entregues(l)}/${etapas(l).length}`.padEnd(7)} ${duracao(l.totais.duracaoMs).padEnd(10)} ${gasto(l.totais.custo, l.totais.tokens, l.config.agente)}`,
        );
      return 0;
    }
    case 'loops:new': {
      const nome = texto(a.opcoes.nome);
      if (!nome) throw new Error('informe --nome=<kebab-case>');
      const specs = texto(a.opcoes.specs);
      if (specs) {
        const loop = criarDeSpecs(projeto, nome, path.resolve(specs), {}, { agente: agenteDe(a), modelo: texto(a.opcoes.modelo) });
        if (temGarantias(garantiasDe(a))) ajustarGarantias(projeto, nome, garantiasDe(a));
        if (Object.keys(orcamentoDe(a)).length) definirOrcamento(projeto, nome, orcamentoDe(a));
        saida(`loop "${nome}" criado com ${etapas(loop).length} etapa(s) de specs prontas (já aprovado)`);
        return 0;
      }
      const objetivo = texto(a.opcoes.objetivo);
      if (!objetivo) throw new Error('informe --objetivo="…" ou --specs=<pasta>');
      const agente = agenteDe(a) ?? agentePadrao();
      saida(`planejando com o ${AGENTES[agente].nome} (só leitura)…`);
      const loop = await planejarLoop(projeto, nome, objetivo, {
        agente,
        modelo: texto(a.opcoes.modelo),
        aoAtividade: (x) => saida(`  ${x.ferramenta ?? '·'} ${x.texto}`),
      });
      if (temGarantias(garantiasDe(a))) ajustarGarantias(projeto, nome, garantiasDe(a));
      if (Object.keys(orcamentoDe(a)).length) definirOrcamento(projeto, nome, orcamentoDe(a));
      saida(`rascunho "${nome}": ${loop.fases.length} fase(s), ${etapas(loop).length} etapa(s). Revise ${path.relative(projeto.raiz, caminhos(projeto, nome).plano)} e aprove com: aikit loops:approve --loop=${nome}`);
      return 0;
    }
    case 'avaliar:cenarios': {
      for (const c of listarCenarios(projeto)) saida(`${c.id.padEnd(22)} ${c.fonte.padEnd(8)} ${c.titulo} · ${c.aceite.length} aceite(s)`);
      return 0;
    }
    case 'avaliar': {
      const agente = agenteDe(a) ?? agentePadrao();
      const cenarios = texto(a.opcoes.cenario)?.split(',').map((c) => c.trim()).filter(Boolean);
      const repeticoes = Number(texto(a.opcoes.repeticoes) ?? 1);
      if (!Number.isInteger(repeticoes) || repeticoes < 1) throw new Error('--repeticoes precisa ser um número a partir de 1');
      const quantos = (cenarios?.length ?? listarCenarios(projeto).length) * repeticoes;
      if (!agenteFalso(agente) && !a.opcoes.confirmar) {
        saida(`isto roda ${quantos} loop(s) de verdade com o ${AGENTES[agente].nome} e gasta tokens (os cenários do aikit têm orçamento de até US$ 5 cada).`);
        saida('confirme com --confirmar');
        return 2;
      }
      saida(`avaliando ${quantos} execução(ões) com o ${AGENTES[agente].nome}${texto(a.opcoes.modelo) ? ` · ${texto(a.opcoes.modelo)}` : ''}…`);
      const r = await avaliar(projeto, { agente, modelo: texto(a.opcoes.modelo), cenarios, repeticoes, manter: !!a.opcoes.manter, aoLog: saida });
      saida('');
      saida(relatorioEmMarkdown(r, anteriorComparavel(projeto, r)));
      saida(`relatório: .aikit/avaliacoes/${r.id}.md`);
      return r.resultados.every((x) => x.sucesso) ? 0 : 1;
    }
    case 'avaliar:relatorios': {
      const rs = listarRelatorios(projeto);
      if (!rs.length) saida('nenhuma avaliação ainda. Rode: aikit avaliar');
      for (const r of rs.slice(0, 20)) {
        const s = r.resultados.filter((x) => x.sucesso).length;
        saida(`${r.id.padEnd(44)} ${String(s).padStart(2)}/${String(r.resultados.length).padEnd(3)} sucesso · prompts ${r.prompts} · aikit ${r.aikit}`);
      }
      return 0;
    }
    case 'avaliar:comparar': {
      const rs = listarRelatorios(projeto);
      const achar = (id: string | undefined, padrao: number) => (id ? rs.find((r) => r.id.startsWith(id)) : rs[padrao]);
      const depois = achar(texto(a.opcoes.depois), 0);
      const antes = achar(texto(a.opcoes.antes), 1);
      if (!antes || !depois) throw new Error('são precisas duas avaliações para comparar');
      saida(`${antes.id} (prompts ${antes.prompts}) → ${depois.id} (prompts ${depois.prompts})`);
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      for (const c of comparar(antes, depois))
        saida(`  ${c.cenario.padEnd(22)} sucesso ${pct(c.taxaDeSucesso[0])} → ${pct(c.taxaDeSucesso[1])} · custo ${usd(c.custoMedio[0])} → ${usd(c.custoMedio[1])} · tempo ${duracao(c.duracaoMedia[0])} → ${duracao(c.duracaoMedia[1])}`);
      return 0;
    }
    case 'memoria': {
      const skills = listarSkills(projeto.raiz);
      if (contextoDoProjeto(projeto.raiz).vazio) saida('! o projeto não tem contexto para os agentes (README, AGENTS.md, skills). Gere com: aikit memoria:gerar\n');
      saida(skills.length ? `skills (${skills.length}):` : 'nenhuma skill no projeto. Gere com: aikit memoria:gerar');
      for (const s of skills) saida(`  ${s.problemas.length ? '!' : '✔'} ${s.nome.padEnd(28)} ${s.arquivo}${s.problemas.length ? `  (${s.problemas.join('; ')})` : ''}`);
      const fontes = aprendizadosDosLoops(projeto);
      saida(fontes.length ? `\naprendizados:` : '\nnenhum aprendizado registrado nos loops');
      for (const f of fontes) saida(`  ${f.loop.padEnd(28)} ${String(f.linhas.length).padStart(3)} · ${f.arquivo}`);
      return 0;
    }
    case 'memoria:gerar':
    case 'memoria:consolidar': {
      const agente = agenteDe(a) ?? agentePadrao();
      const gerar = a.comando === 'memoria:gerar';
      saida(`${gerar ? 'gerando as skills' : 'consolidando os aprendizados'} com o ${AGENTES[agente].nome}…`);
      const opcoes = { agente, modelo: texto(a.opcoes.modelo), loop: texto(a.opcoes.loop), aoAtividade: (x: { ferramenta?: string; texto: string }) => saida(`  ${x.ferramenta ?? '·'} ${x.texto}`) };
      const r: ResultadoDeMemoria = gerar ? await gerarSkills(projeto, opcoes) : await consolidarMemoria(projeto, opcoes);
      for (const c of r.criadas) saida(`+ ${c}`);
      for (const c of r.atualizadas) saida(`~ ${c}`);
      for (const s of r.skills.filter((x) => x.problemas.length)) saida(`! ${s.arquivo}: ${s.problemas.join('; ')}`);
      if (r.resumo) saida(r.resumo);
      saida('as skills (e o AGENTS.md, se foi criado) ficaram sem commit: revise e versione quando estiverem bons');
      return 0;
    }
    case 'agente': {
      const usar = agenteDe(a, 'usar');
      if (usar) {
        preferir(usar, texto(a.opcoes.modelo));
        saida(`agente preferido desta máquina: ${AGENTES[usar].nome}${texto(a.opcoes.modelo) ? ` · modelo ${texto(a.opcoes.modelo)}` : ''}`);
        return 0;
      }
      const p = lerPreferencias();
      const padrao = agentePadrao();
      for (const ag of detectarAgentes(true))
        saida(
          `${ag.id === padrao ? '▶' : ' '} ${ag.nome.padEnd(16)} ${(ag.instalado ? ag.versao ?? 'instalado' : 'não instalado').padEnd(28)} ${p.modelos?.[ag.id] ? `modelo ${p.modelos[ag.id]}` : ag.instalado ? 'modelo padrão' : ag.instalar}${p.precos?.[ag.id] ? ` · $ ${p.precos[ag.id]} por 1 milhão de tokens` : ''}`,
        );
      saida(p.agente ? '' : '\nnenhum agente escolhido: vale o primeiro instalado. Escolha com: aikit agente --usar=<agente>');
      return 0;
    }
    case 'agente:preco': {
      const agente = agenteDe(a);
      if (!agente) throw new Error(`informe --agente (${IDS_DE_AGENTE.join(', ')})`);
      const valor = Number(texto(a.opcoes.valor)?.replace(',', '.') ?? '');
      if (texto(a.opcoes.valor) === undefined || !Number.isFinite(valor)) throw new Error('informe --valor (dólares por 1 milhão de tokens; 0 remove)');
      definirPrecoDoToken(agente, valor || undefined);
      saida(valor ? `${AGENTES[agente].nome}: $ ${valor} por 1 milhão de tokens` : `${AGENTES[agente].nome}: sem preço do token (só tokens)`);
      return 0;
    }
    case 'cotacao': {
      const bruto = texto(a.opcoes.valor);
      const valor = Number(bruto?.replace(',', '.') ?? '');
      if (bruto === undefined || !Number.isFinite(valor)) {
        const atual = lerPreferencias().cotacao;
        saida(atual ? `cotação do dólar: R$ ${atual} (o gasto aparece em reais). Troque com: aikit cotacao --valor=5.50` : 'sem cotação: o gasto aparece em dólares. Defina com: aikit cotacao --valor=5.50');
        return 0;
      }
      definirCotacao(valor || undefined);
      saida(valor ? `cotação do dólar: R$ ${valor}` : 'sem cotação: o gasto volta a aparecer em dólares');
      return 0;
    }
    case 'loops:agente': {
      const nome = escolherLoop(a);
      const agente = agenteDe(a);
      if (!agente) throw new Error(`informe --agente (${IDS_DE_AGENTE.join(', ')})`);
      trocarAgente(projeto, nome, agente, texto(a.opcoes.modelo));
      saida(`o loop "${nome}" agora usa o ${AGENTES[agente].nome}${texto(a.opcoes.modelo) ? ` · modelo ${texto(a.opcoes.modelo)}` : ''}`);
      return 0;
    }
    case 'loops:garantias': {
      const nome = escolherLoop(a);
      const g = garantiasDe(a);
      if (temGarantias(g)) ajustarGarantias(projeto, nome, g);
      const loop = lerLoop(projeto, nome)!;
      const q = loop.config.qualidade;
      saida(`${nome}: critérios ${q?.criterios ? 'sim' : 'não'} · revisão ${q?.revisar ? 'sim' : 'não'} · exigir testes ${q?.exigirTestes ? 'sim' : 'não'} · aprovar fases ${loop.config.aprovarFases ? 'sim' : 'não'} · branch ${loop.config.branch ?? '(a atual)'}`);
      return 0;
    }
    case 'loops:plano': {
      const nome = escolherLoop(a);
      const loop = lerLoop(projeto, nome);
      if (!loop) throw new Error(`loop "${nome}" não encontrado`);
      loop.fases.forEach((f, i) => {
        saida(`fase ${i + 1} · ${f.nome}`);
        for (const e of f.etapas) {
          const trava = travaDaEtapa(loop, e);
          saida(`   ${trava ? '🔒' : '  '} ${String(e.numero).padStart(2)} ${e.titulo}${e.status === 'entregue' ? '  ✔' : loop.iteracao?.etapa === e.numero ? '  ▶' : ''}`);
        }
      });
      for (const h of (loop.historicoDoPlano ?? []).slice(-5)) saida(`  ${new Date(h.em).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} · ${h.quem} · ${h.descricao}`);
      return 0;
    }
    case 'loops:etapa:incluir':
    case 'loops:etapa:editar':
    case 'loops:etapa:remover':
    case 'loops:etapa:mover':
    case 'loops:fase:incluir':
    case 'loops:fase:renomear':
    case 'loops:fase:remover': {
      const nome = escolherLoop(a);
      const numero = (chave: string, obrigatorio = true) => {
        const v = texto(a.opcoes[chave]);
        if (v === undefined) {
          if (obrigatorio) throw new Error(`informe --${chave}`);
          return undefined;
        }
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1) throw new Error(`--${chave} precisa ser um número a partir de 1`);
        return n;
      };
      const fase = (chave = 'fase', obrigatorio = true) => {
        const n = numero(chave, obrigatorio);
        return n === undefined ? undefined : n - 1;
      };
      const posicao = () => {
        const n = numero('posicao', false);
        return n === undefined ? undefined : n - 1;
      };
      const ops: Record<string, () => OperacaoDoPlano> = {
        'loops:etapa:incluir': () => ({ tipo: 'adicionarEtapa', fase: fase()!, titulo: texto(a.opcoes.titulo) ?? '', descricao: texto(a.opcoes.descricao), posicao: posicao() }),
        'loops:etapa:editar': () => ({ tipo: 'editarEtapa', etapa: numero('etapa')!, titulo: texto(a.opcoes.titulo), descricao: texto(a.opcoes.descricao) }),
        'loops:etapa:remover': () => ({ tipo: 'removerEtapa', etapa: numero('etapa')! }),
        'loops:etapa:mover': () => ({ tipo: 'moverEtapa', etapa: numero('etapa')!, fase: fase()!, posicao: posicao() }),
        'loops:fase:incluir': () => ({ tipo: 'adicionarFase', nome: texto(a.opcoes.nome) ?? '', depoisDe: fase('depois', false) }),
        'loops:fase:renomear': () => ({ tipo: 'renomearFase', fase: fase()!, nome: texto(a.opcoes.nome) ?? '' }),
        'loops:fase:remover': () => ({ tipo: 'removerFase', fase: fase()! }),
      };
      const { descricao } = editarPlano(projeto, nome, ops[a.comando!]());
      saida(descricao);
      return 0;
    }
    case 'loops:aprovar-fase': {
      const nome = escolherLoop(a);
      const fase = lerLoop(projeto, nome)?.aprovacaoDeFase?.fase;
      aprovarFase(projeto, nome, texto(a.opcoes.comentario));
      saida(`fase "${fase}" aprovada`);
      if (a.opcoes.continuar) saida(`vigia em segundo plano (pid ${await iniciar(projeto, nome)})`);
      return 0;
    }
    case 'loops:ajustes': {
      const nome = escolherLoop(a);
      const nova = pedirAjustes(projeto, nome, texto(a.opcoes.texto) ?? '');
      saida(`ajustes viraram a etapa ${nova.numero} · ${nova.titulo}. Continue o loop com: aikit loops:start --loop=${nome}`);
      return 0;
    }
    case 'loops:orcamento': {
      const nome = escolherLoop(a);
      const novo = orcamentoDe(a);
      if (Object.keys(novo).length) definirOrcamento(projeto, nome, novo);
      for (const l of descreverOrcamento(projeto, nome)) saida(l);
      return 0;
    }
    case 'loops:approve':
      aprovar(projeto, escolherLoop(a));
      saida('aprovado');
      return 0;
    case 'loops:discard':
      descartar(projeto, escolherLoop(a));
      saida('descartado');
      return 0;
    case 'loops:start': {
      const pid = await iniciar(projeto, escolherLoop(a));
      saida(`vigia em segundo plano (pid ${pid})`);
      return 0;
    }
    case 'loops:pause':
      saida(alternarPausa(projeto, escolherLoop(a)) ? 'pausa pedida (ao fim do passo atual)' : 'pedido de pausa cancelado');
      return 0;
    case 'loops:stop':
      parar(projeto, escolherLoop(a));
      saida('parada pedida');
      return 0;
    case 'loops:status': {
      const nome = escolherLoop(a);
      const loop = lerLoop(projeto, nome);
      if (!loop) throw new Error(`loop "${nome}" não encontrado`);
      const ag = AGENTES[loop.config.agente ?? 'claude'];
      saida(`${loop.nome} · ${loop.titulo} · ${statusEfetivo(projeto, loop)} · ${entregues(loop)}/${etapas(loop).length} etapas · ${duracao(loop.totais.duracaoMs)} · ${gasto(loop.totais.custo, loop.totais.tokens, loop.config.agente)}`);
      saida(`agente: ${ag.nome}${loop.config.modelo ? ` · modelo ${loop.config.modelo}` : ''}`);
      for (const l of descreverOrcamento(projeto, nome)) saida(l);
      if (loop.aprovacaoDeFase) saida(`espera aprovação: ${textoDaAprovacao(loop).motivo}`);
      for (const f of loop.fases) {
        saida(`  ${f.nome}`);
        for (const e of f.etapas) saida(`    ${e.status === 'entregue' ? '✔' : loop.iteracao?.etapa === e.numero ? '▶' : '·'} ${String(e.numero).padStart(2)} ${e.titulo}${e.commit ? `  (${e.commit})` : ''}`);
      }
      if (loop.ultimaExecucao?.motivo) saida(`último desfecho: ${loop.ultimaExecucao.desfecho} · ${loop.ultimaExecucao.motivo}`);
      if (loop.ultimaExecucao?.oQueFazer) saida(`o que fazer: ${loop.ultimaExecucao.oQueFazer}`);
      return 0;
    }
    case 'loops:log': {
      const c = caminhos(projeto, escolherLoop(a));
      let vistos = 0;
      do {
        const eventos = lerEventos(c);
        for (const e of eventos.slice(vistos)) saida(`${hora(e.em)} ${e.nivel.toUpperCase().padEnd(8)} ${e.texto}`);
        vistos = eventos.length;
        if (a.opcoes.seguir) await esperar(1000);
      } while (a.opcoes.seguir);
      return 0;
    }
    case 'testes': {
      const tipos = lerTipos(texto(a.opcoes.tipos));
      const controle = new AbortController();
      process.once('SIGINT', () => controle.abort());
      const r = await executarEsteira(projeto, lerConfig(projeto), {
        tipos,
        origem: texto(a.opcoes.origem) ?? 'manual',
        sinal: controle.signal,
        aoLog: (l) => saida(l),
      });
      saida(`desfecho: ${r.desfecho}${r.mensagem ? ` · ${r.mensagem}` : ''} · ${r.log}`);
      return r.desfecho === 'falha' || r.desfecho === 'cancelado' ? 1 : 0;
    }
    case 'testes:historico': {
      const execucoes = listarExecucoes(projeto).slice(0, 20);
      if (!execucoes.length) saida('nenhuma execução da esteira ainda. Rode: aikit testes');
      for (const r of execucoes)
        saida(
          `${new Date(r.inicio).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).padEnd(17)}  ${r.desfecho.padEnd(10)} ${(r.tipos.length ? r.tipos.join(',') : 'completa').padEnd(28)} ${r.origem.padEnd(20)} ${r.commit}`,
        );
      return 0;
    }
    default:
      process.stderr.write(`comando desconhecido: ${a.comando}\n\n${AJUDA}\n`);
      return 2;
  }
}
