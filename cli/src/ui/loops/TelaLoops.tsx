import { Box, Text, useInput } from 'ink';
import { useState } from 'react';
import { entregues, etapas, listarLoops, ordenarPorStatus, statusEfetivo } from '../../../../core/src/loops/loops.js';
import { cortar, duracao, gasto, ha } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos, MiniBarra, Spinner } from '../comum.js';
import { useDimensoes, usePolling } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { FUNDO_SELECAO, STATUS } from '../tema.js';
import { feitas } from './dados.js';

export function TelaLoops() {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols, rows } = useDimensoes();
  const loops = usePolling(() => ordenarPorStatus(projeto, listarLoops(projeto)), 1000);
  const [sel, setSel] = useState(0);
  const i = Math.min(sel, Math.max(0, loops.length - 1));

  useInput((input, key) => {
    if (key.escape) return nav.voltar();
    if (input === 'n') return nav.ir({ tipo: 'novoLoop' });
    if (key.upArrow) return setSel(Math.max(0, i - 1));
    if (key.downArrow) return setSel(Math.min(loops.length - 1, i + 1));
    if (key.return && loops[i]) return nav.ir({ tipo: 'loop', nome: loops[i].nome });
  });

  const largo = cols >= 100;
  // cada cartão: 2 linhas + a do status/etapa + 1 de espaço; mostra os que cabem em volta do selecionado
  const alturaDoCartao = 4;
  const cabem = Math.max(1, Math.floor((rows - 5) / alturaDoCartao));
  const inicio = Math.max(0, Math.min(i - Math.floor(cabem / 2), loops.length - cabem));
  const visiveis = loops.slice(inicio, inicio + cabem);
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="loops" sub={`${loops.length} no projeto${loops.length > cabem ? ` · ${inicio + 1}-${inicio + visiveis.length}` : ''}`} />
      <Bloco crescer>
        {loops.length === 0 && (
          <Box flexDirection="column" paddingY={1}>
            <Text>Nenhum loop ainda.</Text>
            <Text color="gray">
              <Text bold color="white">
                [n]
              </Text>{' '}
              cria um loop a partir de um objetivo (o Claude planeja as fases e etapas) ou de specs prontas.
            </Text>
          </Box>
        )}
        {visiveis.map((l, j) => {
          const k = inicio + j;
          const status = statusEfetivo(projeto, l);
          const s = STATUS[status];
          const ativo = k === i;
          return (
            <Box key={l.nome} flexDirection="column" backgroundColor={ativo ? FUNDO_SELECAO : undefined} marginTop={j ? 1 : 0}>
              <Box justifyContent="space-between">
                <Text wrap="truncate-end">
                  <Text color="cyan" bold>
                    {ativo ? '❯ ' : '  '}
                  </Text>
                  <Text bold color={ativo ? 'cyan' : undefined}>
                    {l.nome}
                  </Text>
                  <Text color="gray">  {cortar(l.titulo, largo ? 40 : 24)}</Text>
                </Text>
                <Text color={s.cor} bold>
                  {status === 'executando' ? <Spinner cor={s.cor} /> : s.icone} {s.rotulo}
                </Text>
              </Box>
              <Box>
                <Text>{'  '}</Text>
                <Text wrap="truncate-end">
                  {l.fases.map((f, j) => (
                    <Text key={f.nome}>
                      {j > 0 && ' '}
                      <MiniBarra feitas={feitas(f)} total={f.etapas.length} largura={Math.max(3, Math.min(8, f.etapas.length * 2))} cor={feitas(f) === f.etapas.length ? 'green' : s.cor} />
                    </Text>
                  ))}
                  <Text bold>
                    {'  '}
                    {entregues(l)}/{etapas(l).length} etapas
                  </Text>
                  <Text color="gray">
                    {' '}
                    · {duracao(l.totais.duracaoMs)} · {gasto(l.totais.custo, l.totais.tokens, l.config.agente)} · {l.totais.execucoes} execução(ões)
                    {largo && l.ultimaExecucao ? ` · rodou ${ha(l.ultimaExecucao.inicio)}` : ''}
                  </Text>
                </Text>
              </Box>
              {status === 'aguardando' && l.ultimaExecucao?.oQueFazer && (
                <Text color="magenta" wrap="truncate-end">
                  {'  '}◉ o que fazer: {l.ultimaExecucao.oQueFazer}
                </Text>
              )}
              {l.iteracao && status !== 'aguardando' && (
                <Text color="gray" wrap="truncate-end">
                  {'  '}etapa {l.iteracao.etapa} · {etapas(l).find((e) => e.numero === l.iteracao?.etapa)?.titulo} · passo {l.iteracao.passoAtual + 1}/7
                </Text>
              )}
            </Box>
          );
        })}
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos itens={[['↑↓', 'navegar'], ['enter', 'abrir'], ['n', 'novo loop'], ['esc', 'voltar']]} />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
