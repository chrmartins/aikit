import { Box, Text, useInput } from 'ink';
import { useMemo, useState } from 'react';
import { caminhos, etapas, lerEventos } from '../../../../core/src/loops/loops.js';
import { type Evento, type Nivel, NIVEIS, nomeDoPasso, PASSOS, type PassoIteracao, type ResumoPasso, type Sessao } from '../../../../core/src/loops/tipos.js';
import { duracao, gasto, hora, tokensDas, usd } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos, Marcador, Realce } from '../comum.js';
import { useDimensoes, usePolling } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { termosDe } from '../menu/busca.js';
import { MARCA, NIVEL } from '../tema.js';
import { lerEstado } from './dados.js';

const MAX_EVENTOS = 5000;

function LinhaLog({ e, termos }: { e: Evento; termos: string[] }) {
  const n = NIVEL[e.nivel] ?? NIVEL.info;
  return (
    <Text wrap="truncate-end">
      <Text color="gray">{hora(e.em)}  </Text>
      <Text color={n.cor} bold={n.bold}>
        {n.rotulo.padEnd(8)}
      </Text>
      <Text italic={e.nivel === 'claude'} color={e.nivel === 'saida' ? 'gray' : e.nivel === 'erro' ? 'red' : undefined} bold={e.nivel === 'passo'}>
        {e.nivel === 'passo' ? '▸ ' : e.nivel === 'comando' && !e.texto.startsWith('claude') ? '$ ' : ''}
        <Realce texto={e.texto} termos={termos} fundo />
      </Text>
    </Text>
  );
}

function ResumoDoPasso({ passo, sessoes, cols, agente }: { passo: PassoIteracao | ResumoPasso; sessoes: Sessao[]; cols: number; agente?: string }) {
  const recs = passo.recuperacoes ?? [];
  const metade = Math.floor((cols - 4) / 2);
  const totalCusto = sessoes.reduce((s, x) => s + x.custo, 0);
  const totalTurnos = sessoes.reduce((s, x) => s + x.turnos, 0);
  const totalDur = sessoes.reduce((s, x) => s + x.duracaoMs, 0);
  return (
    <Box flexDirection="column">
      <Box>
        <Box width={metade} flexDirection="column" paddingRight={1}>
          <Text color="gray" bold>
            TENTATIVAS
          </Text>
          {Array.from({ length: Math.max(1, passo.tentativas) }, (_, i) => {
            const ultima = i === passo.tentativas - 1;
            const s = ultima ? passo.situacao : 'falhou';
            const r = recs[i];
            return (
              <Box key={i} flexDirection="column">
                <Text wrap="truncate-end">
                  #{i + 1} <Marcador s={s} girar={false} /> <Text color={MARCA[s].cor}>{s}</Text>
                  {ultima && passo.duracaoMs ? <Text color="gray">  {duracao(passo.duracaoMs)} no total</Text> : ''}
                </Text>
                {r && !ultima && (
                  <Text color="gray" wrap="truncate-end">
                    entre #{i + 1} e #{i + 2}: <Text bold color="white">recuperação {r.numero}</Text>{r.custo ? ` · ${usd(r.custo)}` : ''}
                  </Text>
                )}
              </Box>
            );
          })}
          {passo.tentativas === 0 && <Text color="gray">ainda não rodou</Text>}
        </Box>
        <Box width={metade} flexDirection="column">
          <Text color="gray" bold>
            SESSÕES DO AGENTE
          </Text>
          {sessoes.slice(-4).map((s) => (
            <Text key={s.rotulo + s.inicio} wrap="truncate-end">
              <Text color={s.ok ? undefined : 'red'}>{s.rotulo.padEnd(18).slice(0, 18)}</Text>
              <Text color="gray">
                {duracao(s.duracaoMs).padStart(8)} {gasto(s.custo, s.tokens, agente).padStart(14)} {String(s.turnos).padStart(3)} turnos
              </Text>
            </Text>
          ))}
          {!sessoes.length && <Text color="gray">nenhuma sessão nesta iteração</Text>}
          {sessoes.length > 1 && (
            <Text bold>
              {'total'.padEnd(18)}
              {duracao(totalDur).padStart(8)} {gasto(totalCusto, tokensDas(sessoes), agente).padStart(14)} {String(totalTurnos).padStart(3)} turnos
            </Text>
          )}
        </Box>
      </Box>
      {recs.map((r) => (
        <Box key={r.numero} flexDirection="column" marginTop={1}>
          <Box justifyContent="space-between">
            <Text color="gray" bold>
              RECUPERAÇÃO {r.numero} de {recs.length}
            </Text>
            <Text color={r.resolvida ? 'green' : r.precisaPessoa ? 'magenta' : 'red'}>
              {r.resolvida ? '✔ resolvida' : r.precisaPessoa ? '◉ precisa de uma pessoa' : '✖ não resolveu'}
            </Text>
          </Box>
          <Text wrap="truncate-end">
            <Text color="gray">Erro   </Text>
            <Text color="red">{r.erro}</Text>
          </Text>
          {r.causa && (
            <Text wrap="truncate-end">
              <Text color="gray">Causa  </Text>
              {r.causa}
            </Text>
          )}
          {r.oQueFez && (
            <Text wrap="truncate-end">
              <Text color="gray">Ação   </Text>
              {r.oQueFez}
            </Text>
          )}
        </Box>
      ))}
    </Box>
  );
}

function ResumoDaEtapa({ passos, sessoes, agente }: { passos: (PassoIteracao | ResumoPasso)[]; sessoes: Sessao[]; agente?: string }) {
  return (
    <Box flexDirection="column">
      <Text color="gray" bold>
        PASSOS
      </Text>
      {passos.map((p) => (
        <Text key={p.id} wrap="truncate-end">
          <Marcador s={p.situacao} girar={false} /> {nomeDoPasso(p.id).padEnd(28)}
          <Text color="gray">
            {(p.situacao === 'pendente' ? '' : duracao(p.duracaoMs)).padStart(9)} {(p.situacao === 'pendente' ? '' : gasto(p.custo, tokensDas(sessoes, p.id), agente)).padStart(14)}
            {p.tentativas > 1 ? `  ${p.tentativas} tentativas` : ''}
            {p.recuperacoes?.length ? ` · ${p.recuperacoes.length} recuperação(ões)` : ''}
          </Text>
        </Text>
      ))}
    </Box>
  );
}

export function TelaLogs({ nome, etapa: numero, passo: idPasso }: { nome: string; etapa?: number; passo?: string }) {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols, rows } = useDimensoes();
  const c = caminhos(projeto, nome);
  const estado = usePolling(() => lerEstado(projeto, nome), 1000, [nome]);
  const eventos = usePolling(() => lerEventos(c, MAX_EVENTOS), 1000, [nome]);
  const [ativos, setAtivos] = useState(new Set<Nivel>(NIVEIS));
  const [busca, setBusca] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [topo, setTopo] = useState<number | 'fim'>('fim');
  const [passo, setPasso] = useState<string | undefined>(idPasso);

  const loop = estado?.loop;
  const etapa = loop && numero ? etapas(loop).find((e) => e.numero === numero) : undefined;
  const it = loop?.iteracao && loop.iteracao.etapa === numero ? loop.iteracao : undefined;
  const passos: (PassoIteracao | ResumoPasso)[] = it?.passos ?? etapa?.passos ?? [];
  const passoAtual = passo ? passos.find((p) => p.id === passo) : undefined;
  const sessoes = (it ? (estado?.agora?.sessoes ?? []) : (etapa?.sessoes ?? [])).filter((s) => !passo || s.passo === passo);

  const termos = termosDe(busca);
  const linhas = useMemo(
    () => eventos.filter((e) => ativos.has(e.nivel) && (!numero || e.etapa === numero) && (!passo || e.passo === passo)),
    [eventos, ativos, numero, passo],
  );
  const alturaResumo = numero ? (passoAtual ? 5 + (passoAtual.recuperacoes?.length ?? 0) * 4 : passos.length + 1) : 0;
  // topo, divisores, filtro, rodapé da lista, atalhos e base: o resto é log
  const altura = Math.max(4, rows - 9 - (numero ? 3 + alturaResumo : 0));
  const inicio = topo === 'fim' ? Math.max(0, linhas.length - altura) : Math.min(topo, Math.max(0, linhas.length - altura));
  const ocorrencias = termos.length ? linhas.filter((l) => termos.every((t) => l.texto.toLowerCase().includes(t))).length : 0;

  useInput(
    (input, key) => {
      if (key.escape) return nav.voltar();
      if (input === '/') return setBuscando(true);
      if (input === 'f') return setTopo(topo === 'fim' ? inicio : 'fim');
      if (input === 'n' && termos.length) {
        const prox = linhas.findIndex((l, i) => i > inicio && termos.every((t) => l.texto.toLowerCase().includes(t)));
        const alvo = prox >= 0 ? prox : linhas.findIndex((l) => termos.every((t) => l.texto.toLowerCase().includes(t)));
        if (alvo >= 0) setTopo(Math.max(0, alvo - 2));
        return;
      }
      if (input === 't' && numero) {
        const ids = PASSOS.map((p) => p.id as string);
        const i = passo ? ids.indexOf(passo) : -1;
        return setPasso(i + 1 < ids.length ? ids[i + 1] : undefined);
      }
      if (/^[1-8]$/.test(input)) {
        const nivel = NIVEIS[Number(input) - 1];
        const novo = new Set(ativos);
        if (novo.has(nivel)) novo.delete(nivel);
        else novo.add(nivel);
        return setAtivos(novo);
      }
      if (input === '0') return setAtivos(new Set(NIVEIS));
      if (key.upArrow) return setTopo(Math.max(0, inicio - 1));
      if (key.downArrow) return setTopo(inicio + 1 >= linhas.length - altura ? 'fim' : inicio + 1);
      if (key.pageUp) return setTopo(Math.max(0, inicio - altura));
      if (key.pageDown) return setTopo(inicio + altura >= linhas.length - altura ? 'fim' : inicio + altura);
    },
    { isActive: !buscando },
  );
  useInput(
    (input, key) => {
      if (key.return || key.escape) return setBuscando(false);
      if (key.backspace || key.delete) return setBusca(busca.slice(0, -1));
      if (input && !key.ctrl && !key.meta) setBusca(busca + input);
    },
    { isActive: buscando },
  );

  const titulo = [nome, numero ? `etapa ${numero}` : 'log', passo ? `passo ${PASSOS.findIndex((p) => p.id === passo) + 1} de ${PASSOS.length}` : undefined].filter(Boolean).join(' › ');
  const barra = linhas.length > altura ? Math.max(1, Math.round((altura / linhas.length) * altura)) : 0;
  const posBarra = linhas.length > altura ? Math.round((inicio / Math.max(1, linhas.length - altura)) * (altura - barra)) : 0;

  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo={titulo} />
      {numero && (
        <>
          <Bloco>
            {passoAtual ? (
              <Box justifyContent="space-between">
                <Text bold>
                  <Marcador s={passoAtual.situacao} /> {nomeDoPasso(passoAtual.id)}
                  <Text color={MARCA[passoAtual.situacao].cor}>
                    {'   '}
                    {passoAtual.situacao}
                    {passoAtual.detalhe ? ` · ${passoAtual.detalhe}` : ''}
                  </Text>
                </Text>
                <Text bold>
                  {duracao(passoAtual.duracaoMs)} · {gasto(passoAtual.custo, tokensDas(sessoes), loop?.config.agente)} · {passoAtual.tentativas} tentativa(s) · {sessoes.length} sessão(ões)
                </Text>
              </Box>
            ) : (
              <Box justifyContent="space-between">
                <Text bold wrap="truncate-end">
                  Etapa {numero} · {etapa?.titulo}
                </Text>
                <Text color="gray">
                  {etapa?.status === 'entregue' ? `entregue · commit ${etapa.commit ?? '–'} · ${duracao(etapa.duracaoMs)} · ${gasto(etapa.custo, tokensDas(etapa.sessoes ?? []), loop?.config.agente)}` : it ? `em andamento · iteração ${it.numero}` : 'pendente'}
                </Text>
              </Box>
            )}
          </Bloco>
          <Divisor cols={cols} />
          <Bloco>{passoAtual ? <ResumoDoPasso passo={passoAtual} sessoes={sessoes} cols={cols} agente={loop?.config.agente} /> : passos.length ? <ResumoDaEtapa passos={passos} sessoes={sessoes} agente={loop?.config.agente} /> : <Text color="gray">ainda não começou</Text>}</Bloco>
          <Divisor cols={cols} />
        </>
      )}
      <Bloco>
        <Box justifyContent="space-between">
          <Text wrap="truncate-end">
            <Text color="gray">NÍVEIS </Text>
            {NIVEIS.map((n, i) => (
              <Text key={n} color={ativos.has(n) ? (NIVEL[n].cor ?? 'white') : 'gray'} dimColor={!ativos.has(n)} strikethrough={!ativos.has(n)}>
                {' '}
                {i + 1}●{n === 'saida' ? 'saída' : n}
              </Text>
            ))}
          </Text>
          <Text>
            {buscando || busca ? (
              <>
                <Text bold>/{busca}</Text>
                {buscando && <Text color="cyan">▏</Text>}
                <Text color="gray"> {ocorrencias} ocorrência(s)</Text>
              </>
            ) : (
              <Text color="gray">/ buscar</Text>
            )}
          </Text>
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco crescer>
        <Box height={altura}>
          <Box flexDirection="column" flexGrow={1}>
            {linhas.length === 0 && <Text color="gray">nenhuma linha {numero ? 'desta etapa' : 'ainda'}{passo ? ' neste passo' : ''}</Text>}
            {linhas.slice(inicio, inicio + altura).map((l, i) => (
              <LinhaLog key={`${inicio + i}`} e={l} termos={termos} />
            ))}
          </Box>
          {barra > 0 && (
            <Box flexDirection="column" width={1}>
              {Array.from({ length: altura }, (_, i) => (
                <Text key={i} color={i >= posBarra && i < posBarra + barra ? 'cyan' : 'gray'}>
                  {i >= posBarra && i < posBarra + barra ? '┃' : '│'}
                </Text>
              ))}
            </Box>
          )}
        </Box>
        <Box justifyContent="space-between">
          <Text color="gray">
            linhas {linhas.length ? inicio + 1 : 0}-{Math.min(linhas.length, inicio + altura)} de {linhas.length} · seguir: {topo === 'fim' ? 'ligado' : 'desligado'}
          </Text>
          <Text color="gray">
            passo: {passo ? nomeDoPasso(passo) : 'todos'} · níveis: {ativos.size === NIVEIS.length ? 'todos' : ativos.size}
          </Text>
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos
          itens={[
            ['esc', 'voltar'],
            ['↑↓', 'rolar'],
            ['/', 'buscar'],
            ['n', 'próxima'],
            ['1-8', 'níveis'],
            ...(numero ? ([['t', 'passo']] as [string, string][]) : []),
            ['f', 'seguir'],
          ]}
        />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
