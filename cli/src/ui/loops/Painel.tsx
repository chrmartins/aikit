import { aprovarFase } from '../../../../core/src/loops/fases.js';
import { limiteMaisProximo } from '../../../../core/src/loops/orcamento.js';
import { AGENTES } from '../../../../core/src/agentes/agentes.js';
import { Box, Text, useInput } from 'ink';
import { useState } from 'react';
import { alternarPausa, aprovar, conferir, descartar, iniciar, parar } from '../../../../core/src/loops/controle.js';
import { etapas, faseDe } from '../../../../core/src/loops/loops.js';
import { nomeDoPasso, type Situacao } from '../../../../core/src/loops/tipos.js';
import { VERSAO } from '../../../../core/src/projeto.js';
import { cortar, duracao, gasto, ha, hora, mensagemDeErro, tokensDas } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos, Barra, Marcador, MiniBarra, Spinner } from '../comum.js';
import { useDimensoes, usePolling, useTique } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { FUNDO_SELECAO, MARCA, STATUS } from '../tema.js';
import { type EstadoDoLoop, etapaEmFoco, feitas, lerEstado, situacaoDaEtapa, situacaoDaFase, tempoTotal } from './dados.js';

const LATERAL = 30;

function Cabecalho({ e, largura }: { e: EstadoDoLoop; largura: number }) {
  const agora = useTique(1000);
  const { loop, status } = e;
  const s = STATUS[status];
  const todas = etapas(loop);
  const entregues = todas.filter((x) => x.status === 'entregue').length;
  const foco = etapaEmFoco(loop);
  const fase = faseDe(loop, foco);
  const iFase = fase ? loop.fases.indexOf(fase) + 1 : 0;
  const ultima = e.agora?.atividades.at(-1)?.em ?? e.agora?.atualizadoEm;
  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Text wrap="truncate-end">
          <Text bold>◆ {loop.nome}</Text>
          <Text color="gray">  {cortar(loop.titulo, Math.max(10, largura - loop.nome.length - 40))} · execução #{loop.totais.execucoes}</Text>
        </Text>
        <Text color={s.cor} bold>
          {status === 'executando' ? <Spinner cor={s.cor} /> : s.icone} {e.pausaPedida ? 'PAUSANDO…' : s.rotulo}
        </Text>
      </Box>
      <Box justifyContent="space-between">
        <Text wrap="truncate-end">
          <Text color="gray">tempo </Text>
          <Text bold>{duracao(tempoTotal(e, agora))}</Text>
          <Text color="gray">   custo </Text>
          <Text bold>{gasto(loop.totais.custo, loop.totais.tokens, loop.config.agente)}</Text>
          {fase && (
            <>
              <Text color="gray">   fase </Text>
              <Text bold>
                {iFase}/{loop.fases.length} {fase.nome}
              </Text>
            </>
          )}
        </Text>
        {largura >= 90 && loop.ultimaExecucao && (
          <Text color="gray">
            início {hora(loop.ultimaExecucao.inicio)}
            {status === 'executando' && ultima ? ` · última atividade ${ha(ultima, agora)}` : ''}
          </Text>
        )}
      </Box>
      <Box>
        <Barra feitas={entregues} total={todas.length} largura={largura - 24} cor={s.cor} atual={loop.iteracao ? 1 : 0} />
        <Text bold>
          {'  '}
          {entregues}/{todas.length} etapas
        </Text>
        <Text color="gray"> · {todas.length ? Math.round((entregues / todas.length) * 100) : 0}%</Text>
      </Box>
    </Box>
  );
}

function Plano({ e, selecionada, altura, largura = LATERAL }: { e: EstadoDoLoop; selecionada: number; altura: number; largura?: number }) {
  const { loop, status } = e;
  const linhas: React.ReactNode[] = [];
  const faseSel = faseDe(loop, selecionada);
  // com altura de sobra, todas as fases ficam abertas; senão, só a selecionada e a em andamento
  const tudoCabe = loop.fases.reduce((n, f) => n + f.etapas.length + 2, 0) <= altura;
  for (const f of loop.fases) {
    const aberta = tudoCabe || f === faseSel || f.etapas.some((x) => x.numero === loop.iteracao?.etapa);
    const sf = situacaoDaFase(loop, f, status);
    if (aberta && linhas.length) linhas.push(<Text key={`${f.nome}-esp`}> </Text>);
    linhas.push(
      <Box key={f.nome} justifyContent="space-between">
        <Text wrap="truncate-end" color={sf === 'rodando' ? 'cyan' : undefined} bold={aberta}>
          <Marcador s={sf} girar={false} /> {f.nome}
        </Text>
        <Text color={sf === 'rodando' ? 'cyan' : 'gray'}>
          {feitas(f)}/{f.etapas.length}
        </Text>
      </Box>,
    );
    if (aberta)
      for (const x of f.etapas) {
        const sel = x.numero === selecionada;
        const sit = situacaoDaEtapa(loop, x, status);
        linhas.push(
          <Text key={x.numero} wrap="truncate-end" backgroundColor={sel ? FUNDO_SELECAO : undefined} bold={sel} color={sit === 'rodando' ? 'cyan' : sit === 'pendente' ? 'gray' : undefined}>
            {sel ? '▸ ' : '  '}
            <Marcador s={sit} />
            {` ${String(x.numero).padStart(2)} ${x.titulo}`}
          </Text>,
        );
      }
  }
  // mantém a etapa selecionada visível
  const indiceSel = linhas.findIndex((l) => (l as { key?: string }).key === String(selecionada));
  const inicio = Math.max(0, Math.min(indiceSel - Math.floor(altura / 2), linhas.length - altura));
  return (
    <Box flexDirection="column" width={largura - 1} paddingX={1} flexShrink={0}>
      <Text color="gray" bold>
        PLANO
      </Text>
      <Text> </Text>
      {linhas.slice(inicio, inicio + altura)}
    </Box>
  );
}

function FasesEmLinha({ e }: { e: EstadoDoLoop }) {
  return (
    <Text wrap="truncate-end">
      {e.loop.fases.map((f, i) => (
        <Text key={f.nome}>
          {i > 0 && <Text color="gray"> · </Text>}
          <Marcador s={situacaoDaFase(e.loop, f, e.status)} girar={false} /> {f.nome}{' '}
          <Text color="gray">
            {feitas(f)}/{f.etapas.length}
          </Text>
        </Text>
      ))}
    </Text>
  );
}

function LinhaPasso({ id, situacao, duracaoMs, custo, tokens, agente, tentativas, recuperado, cor, ativo, largo }: {
  id: string;
  agente?: string;
  situacao: Situacao;
  duracaoMs?: number;
  custo?: number;
  tokens?: number;
  tentativas?: number;
  recuperado?: boolean;
  cor: string;
  ativo: boolean;
  largo: boolean;
}) {
  const c = ativo ? cor : MARCA[situacao].cor;
  return (
    <Box>
      <Box width={3}>
        <Text color={c} bold={ativo}>
          {ativo && cor === 'cyan' ? <Spinner cor={c} /> : ativo ? '▶' : MARCA[situacao].icone}
        </Text>
      </Box>
      <Box width={largo ? 28 : 26}>
        <Text bold={ativo} color={ativo ? c : situacao === 'pendente' ? 'gray' : undefined}>
          {nomeDoPasso(id)}
        </Text>
      </Box>
      <Box width={9} justifyContent="flex-end">
        <Text color={ativo ? c : undefined}>{situacao === 'pendente' ? '' : duracao(duracaoMs)}</Text>
      </Box>
      <Box width={11} justifyContent="flex-end">
        <Text color="gray">{situacao === 'pendente' ? '' : gasto(custo, tokens, agente)}</Text>
      </Box>
      {(tentativas ?? 0) > 1 && (
        <Text color="yellow" wrap="truncate-end">
          {'  '}
          {tentativas}× · {recuperado ? 'recuperado' : situacao === 'falhou' ? 'falhou' : 'recuperando'}
        </Text>
      )}
      {(tentativas ?? 0) <= 1 && recuperado && <Text color="yellow">  recuperado</Text>}
    </Box>
  );
}

function EtapaAtual({ e, numero, largura, altura }: { e: EstadoDoLoop; numero: number; largura: number; altura: number }) {
  const agora = useTique(1000);
  const { loop, status } = e;
  const etapa = etapas(loop).find((x) => x.numero === numero);
  if (!etapa) return <Text color="gray">nenhuma etapa</Text>;
  const fase = faseDe(loop, numero);
  const it = loop.iteracao?.etapa === numero ? loop.iteracao : undefined;
  const cor = STATUS[status].cor;
  const largo = largura >= 60;
  const custoIt = it?.passos.reduce((s, p) => s + p.custo, 0) ?? etapa.custo;
  const durIt = it ? it.passos.reduce((s, p) => s + p.duracaoMs, 0) + (status === 'executando' && e.agora?.passoDesde ? agora - e.agora.passoDesde : 0) : etapa.duracaoMs;
  const sessao = e.agora?.sessaoAtual;
  // o que sobra da altura vai para a atividade do agente (nada de cortar linhas no meio)
  const linhasDosPassos = it
    ? it.passos.length + (e.agora?.tarefas && e.status === 'executando' ? 1 : 0) + it.passos.filter((p) => p.situacao === 'falhou' && p.detalhe).length
    : etapa.status === 'entregue' && etapa.passos
      ? etapa.passos.length
      : 2 + Math.ceil(Math.min(etapa.descricao.length, largura * 4) / Math.max(20, largura));
  const fixas = 3 + linhasDosPassos + 2 + (e.agora?.espera ? 1 : 0) + (e.agora?.paralelo ? 1 : 0);
  const cabem = Math.max(0, Math.min(40, altura - fixas));
  const mostrarAtividade = cabem >= 2;
  const atividades = (e.agora?.atividades ?? []).slice(-cabem);
  return (
    <Box flexDirection="column" flexShrink={0}>
      <Box justifyContent="space-between">
        <Text bold wrap="truncate-end">
          ETAPA {etapa.numero} · {etapa.titulo}
        </Text>
        <Text color="gray">{it ? `iteração ${it.numero}` : etapa.status === 'entregue' ? `entregue · ${etapa.commit ?? 'sem commit'}` : 'pendente'}</Text>
      </Box>
      <Text color="gray" wrap="truncate-end">
        {fase?.nome} · {etapa.spec}
        {it && ` · iniciada ${hora(it.inicio)}`}
        {(it || etapa.status === 'entregue') && ` · ${duracao(durIt)} · ${gasto(custoIt, tokensDas(it ? (e.agora?.sessoes ?? []) : (etapa.sessoes ?? [])), loop.config.agente)}`}
        {etapa.specPronta && ' · spec pronta'}
      </Text>
      <Text> </Text>
      {it ? (
        it.passos.map((p, i) => {
          const ativo = i === it.passoAtual && (p.situacao === 'rodando' || (status === 'executando' && p.situacao === 'pendente'));
          const dur = ativo && status === 'executando' && e.agora?.passoDesde ? p.duracaoMs + (agora - e.agora.passoDesde) : p.duracaoMs;
          const tarefas = ativo && p.id === 'aplicar' ? e.agora?.tarefas : undefined;
          return (
            <Box key={p.id} flexDirection="column">
              <LinhaPasso
                id={p.id}
                situacao={ativo ? 'rodando' : p.situacao}
                duracaoMs={dur}
                custo={p.custo}
                tokens={tokensDas(e.agora?.sessoes ?? [], p.id)}
                agente={loop.config.agente}
                tentativas={p.tentativas}
                recuperado={p.recuperacoes?.some((r) => r.resolvida)}
                cor={cor}
                ativo={ativo}
                largo={largo}
              />
              {tarefas && tarefas.total > 0 && (
                <Box paddingLeft={3}>
                  <MiniBarra feitas={tarefas.feitas} total={tarefas.total} largura={14} cor={cor} />
                  <Text bold>
                    {' '}
                    {tarefas.feitas}/{tarefas.total} tarefas
                  </Text>
                  {tarefas.atual && (
                    <Text color="gray" wrap="truncate-end">
                      {' '}
                      · {tarefas.atual}
                    </Text>
                  )}
                </Box>
              )}
              {p.situacao === 'falhou' && p.detalhe && (
                <Text color="red" wrap="truncate-end">
                  {'   '}
                  {p.detalhe}
                </Text>
              )}
            </Box>
          );
        })
      ) : etapa.status === 'entregue' && etapa.passos ? (
        etapa.passos.map((p) => <LinhaPasso key={p.id} {...p} recuperado={p.situacao === 'aviso'} cor={cor} ativo={false} largo={largo} />)
      ) : (
        <Box flexDirection="column">
          <Text wrap="wrap" color="gray">
            {cortar(etapa.descricao || 'sem descrição', largura * 4)}
          </Text>
          <Text color="gray">Ainda não começou: os 7 passos rodam quando chegar a vez desta etapa.</Text>
        </Box>
      )}
      {mostrarAtividade && (it || status === 'executando') && (
        <>
          <Text> </Text>
          <Box justifyContent="space-between">
            <Text color="gray" bold>
              ATIVIDADE DO AGENTE
            </Text>
            <Text color="gray">{sessao ? `sessão ${sessao.rotulo} · ${sessao.turnos} turnos` : e.agora?.espera ? '' : 'sem sessão aberta'}</Text>
          </Box>
          {e.agora?.espera && <Text color="yellow">‖ {e.agora.espera}</Text>}
          {e.agora?.paralelo && (
            <Text color="gray" wrap="truncate-end">
              <Text color="cyan">∥</Text> em paralelo: {e.agora.paralelo}
            </Text>
          )}
          {atividades.length === 0 && <Text color="gray">—</Text>}
          {atividades.map((a, i) => {
            const ultima = i === atividades.length - 1 && status === 'executando';
            return (
              <Text key={`${a.em}-${i}`} wrap="truncate-end">
                <Text color="gray">{hora(a.em)} </Text>
                {a.tipo === 'ferramenta' ? (
                  <>
                    <Text bold color={ultima ? 'cyan' : undefined}>
                      {(a.ferramenta ?? '').padEnd(6)}
                    </Text>{' '}
                    {a.texto}
                  </>
                ) : (
                  <>
                    <Text color="gray">Claude </Text>
                    <Text italic>{a.texto}</Text>
                  </>
                )}
              </Text>
            );
          })}
        </>
      )}
    </Box>
  );
}

function Aviso({ e }: { e: EstadoDoLoop }) {
  const { status, loop } = e;
  const u = loop.ultimaExecucao;
  const s = STATUS[status];
  if (status === 'rascunho')
    return (
      <Text wrap="wrap">
        <Text color="yellow" bold>
          ✎ RASCUNHO{' '}
        </Text>
        revise o plano ({loop.fases.length} fases, {etapas(loop).length} etapas) em .aikit/loops/{loop.nome}/plano.md · <Text bold>[a]</Text> aprovar ·{' '}
        <Text bold>[D]</Text> descartar
      </Text>
    );
  if (status === 'aguardando' && loop.aprovacaoDeFase)
    return (
      <Box flexDirection="column">
        <Text color="magenta" bold wrap="truncate-end">
          ◉ REVISE A FASE · {loop.aprovacaoDeFase.fase} foi entregue{loop.aprovacaoDeFase.proxima ? ` · depois vem ${loop.aprovacaoDeFase.proxima}` : ''}
        </Text>
        <Text wrap="wrap">
          <Text color="magenta">commits </Text>
          {loop.aprovacaoDeFase.commits.join(' ') || '—'} · <Text bold>[a]</Text> aprova e <Text bold>[i]</Text> continua · ajustes:{' '}
          <Text color="cyan">aikit loops:ajustes --loop={loop.nome} --texto="…"</Text>
        </Text>
      </Box>
    );
  if (status === 'aguardando')
    return (
      <Box flexDirection="column">
        <Text color="magenta" bold wrap="truncate-end">
          ◉ PRECISA DE VOCÊ · {u?.motivo ?? 'o loop parou e espera uma pessoa'}
        </Text>
        <Text wrap="wrap">
          <Text color="magenta">o que fazer: </Text>
          {u?.oQueFazer ?? 'confira o log'} · depois <Text bold>[i]</Text> continua do passo em que parou
        </Text>
      </Box>
    );
  if (status === 'pendente')
    return (
      <Text>
        <Text color="gray">○ pronto para começar · </Text>
        <Text bold>[i]</Text> inicia em segundo plano (pode fechar o terminal)
      </Text>
    );
  if (status === 'concluido')
    return (
      <Text color="green" bold>
        ✔ todas as etapas entregues · {duracao(loop.totais.duracaoMs)} · {gasto(loop.totais.custo, loop.totais.tokens, loop.config.agente)} · {loop.totais.commits} commits
      </Text>
    );
  return (
    <Text wrap="wrap">
      <Text color={s.cor} bold>
        {s.icone} {s.rotulo}
      </Text>
      {u?.motivo ? ` · ${u.motivo}` : ''} · <Text bold>[i]</Text> continua do passo em que parou
    </Text>
  );
}

/** O limite do orçamento mais perto de acabar, para o topo do painel. */
function textoDoLimite(loop: Parameters<typeof limiteMaisProximo>[0]): string {
  const l = limiteMaisProximo(loop);
  return l ? ` · orçamento ${l.texto} (${Math.round(l.fracao * 100)}%)` : '';
}

export function Painel({ nome }: { nome: string }) {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols, rows } = useDimensoes();
  const e = usePolling(() => lerEstado(projeto, nome), 1000, [nome]);
  const [selecionada, setSelecionada] = useState<number>();
  const [mensagem, setMensagem] = useState<{ texto: string; cor: string }>();
  const [confirmar, setConfirmar] = useState<'parar' | 'descartar'>();

  const foco = e ? etapaEmFoco(e.loop) : 1;
  const sel = selecionada ?? foco;
  const total = e ? etapas(e.loop).length : 0;

  useInput((input, key) => {
    if (!e) {
      if (key.escape) nav.voltar();
      return;
    }
    if (confirmar) {
      if (input === 's' || input === 'y') {
        try {
          if (confirmar === 'parar') {
            parar(projeto, nome);
            setMensagem({ texto: 'parada pedida: o passo em andamento será retomado ao continuar', cor: 'yellow' });
          } else {
            descartar(projeto, nome);
            nav.voltar();
          }
        } catch (erro) {
          setMensagem({ texto: mensagemDeErro(erro), cor: 'red' });
        }
      }
      setConfirmar(undefined);
      return;
    }
    if (key.escape) return nav.voltar();
    if (key.upArrow) return setSelecionada(Math.max(1, sel - 1));
    if (key.downArrow) return setSelecionada(Math.min(total, sel + 1));
    if (key.return) return nav.ir({ tipo: 'logs', nome, etapa: sel });
    if (input === 'l') return nav.ir({ tipo: 'logs', nome });
    if (input === 'd') {
      const it = e.loop.iteracao;
      const passo = it?.passos[Math.min(it.passoAtual, it.passos.length - 1)]?.id;
      return nav.ir({ tipo: 'logs', nome, etapa: it?.etapa ?? sel, passo });
    }
    if (input === 'p' && e.status === 'executando') {
      const pausar = alternarPausa(projeto, nome);
      return setMensagem({ texto: pausar ? 'pausa pedida: o loop para ao fim do passo atual' : 'pedido de pausa cancelado', cor: 'yellow' });
    }
    if (input === 'x' && e.status === 'executando') return setConfirmar('parar');
    if (input === 'a' && e.loop.aprovacaoDeFase && e.status !== 'executando') {
      try {
        const fase = e.loop.aprovacaoDeFase.fase;
        aprovarFase(projeto, nome);
        setMensagem({ texto: `fase "${fase}" aprovada: [i] continua`, cor: 'green' });
      } catch (erro) {
        setMensagem({ texto: mensagemDeErro(erro), cor: 'red' });
      }
      return;
    }
    if (input === 'a' && e.status === 'rascunho') {
      try {
        aprovar(projeto, nome);
        setMensagem({ texto: 'plano aprovado: [i] inicia', cor: 'green' });
      } catch (erro) {
        setMensagem({ texto: mensagemDeErro(erro), cor: 'red' });
      }
      return;
    }
    if (input === 'D' && e.status === 'rascunho') return setConfirmar('descartar');
    if (input === 'i') {
      const problemas = conferir(projeto, e.loop);
      if (problemas.length) return setMensagem({ texto: problemas.join(' · '), cor: 'red' });
      setMensagem({ texto: 'iniciando o vigia em segundo plano…', cor: 'cyan' });
      iniciar(projeto, nome)
        .then((pid) => setMensagem({ texto: `vigia em segundo plano (pid ${pid}) · pode fechar o terminal`, cor: 'green' }))
        .catch((erro: unknown) => setMensagem({ texto: mensagemDeErro(erro), cor: 'red' }));
    }
  });

  if (!e)
    return (
      <Tela cols={cols} rows={rows}>
        <Topo cols={cols} titulo="loop" />
        <Bloco crescer>
          <Text color="red">loop "{nome}" não encontrado · esc volta</Text>
        </Bloco>
        <Base cols={cols} />
      </Tela>
    );

  const largo = cols >= 100;
  const larguraInterna = cols - 4;
  const alertar = e.status !== 'executando';
  // topo + cabeçalho (3) + divisores + rodapé + base; em 80 colunas, mais a linha das fases
  const linhasDoAlerta = alertar ? (e.status === 'aguardando' ? 3 : 2) + (cols < 90 ? 1 : 0) : 0;
  // estimativa da área central (o layout a ocupa por flex; a conta só decide quantas linhas de atividade cabem)
  const altura = Math.max(8, rows - 8 - (largo ? 0 : 2) - linhasDoAlerta - (mensagem ? 1 : 0));
  const lateral = cols >= 150 ? 40 : cols >= 125 ? 34 : LATERAL;
  const teclas: [string, string][] =
    e.status === 'rascunho'
      ? [['a', 'aprovar'], ['D', 'descartar'], ['l', 'logs']]
      : e.status === 'executando'
        ? [['p', e.pausaPedida ? 'cancelar pausa' : 'pausar'], ['x', 'parar'], ['l', 'logs'], ['d', 'detalhes']]
        : e.status === 'concluido'
          ? [['l', 'logs'], ['d', 'detalhes']]
          : [...(e.loop.aprovacaoDeFase ? ([['a', 'aprovar fase']] as [string, string][]) : []), ['i', e.status === 'pendente' ? 'iniciar' : 'continuar'], ['l', 'logs'], ['d', 'detalhes']];
  teclas.push(['↑↓', 'etapas'], ['enter', 'abrir etapa'], ['esc', 'voltar']);

  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="loop" sub={`${AGENTES[e.loop.config.agente ?? 'claude'].nome}${e.loop.config.modelo ? ` · ${e.loop.config.modelo}` : ''}${e.loop.config.branch ? ` · ${e.loop.config.branch}` : ''}${textoDoLimite(e.loop)} · v${VERSAO}`} />
      <Bloco>
        <Cabecalho e={e} largura={larguraInterna} />
      </Bloco>
      {largo ? (
        <>
          <Divisor cols={cols} em={lateral - 1} j="┬" />
          <Box flexGrow={1} flexShrink={1} overflow="hidden">
            <Box width={lateral} flexShrink={0} borderStyle="single" borderColor="gray" borderTop={false} borderBottom={false} borderRight={false} overflow="hidden">
              <Plano e={e} selecionada={sel} altura={altura - 2} largura={lateral} />
            </Box>
            <Box flexGrow={1} borderStyle="single" borderColor="gray" borderTop={false} borderBottom={false} paddingX={1} overflow="hidden">
              <EtapaAtual e={e} numero={sel} largura={cols - lateral - 4} altura={altura} />
            </Box>
          </Box>
          <Divisor cols={cols} em={lateral - 1} j="┴" />
        </>
      ) : (
        <>
          <Divisor cols={cols} />
          <Bloco>
            <FasesEmLinha e={e} />
          </Bloco>
          <Divisor cols={cols} />
          <Bloco crescer>
            <EtapaAtual e={e} numero={sel} largura={larguraInterna} altura={altura} />
          </Bloco>
          <Divisor cols={cols} />
        </>
      )}
      {alertar && (
        <>
          <Bloco cor={e.status === 'aguardando' ? 'magenta' : 'gray'}>
            <Aviso e={e} />
          </Bloco>
          <Divisor cols={cols} />
        </>
      )}
      <Bloco>
        <Box justifyContent="space-between">
          {confirmar ? (
            <Text color="yellow" bold wrap="truncate-end">
              {confirmar === 'parar' ? 'Parar o loop agora? O passo em andamento é interrompido.' : 'Descartar este rascunho?'} [s] sim · qualquer tecla cancela
            </Text>
          ) : mensagem ? (
            <Text color={mensagem.cor} wrap="truncate-end">
              {mensagem.texto}
            </Text>
          ) : (
            <Atalhos itens={teclas} />
          )}
        </Box>
        {mensagem && !confirmar && <Atalhos itens={teclas} />}
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}

