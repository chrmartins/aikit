import { Box, Text, useInput } from 'ink';
import { useState } from 'react';
import { NOME_DO_TIPO } from '../../../../core/src/config.js';
import { listarExecucoes, situacaoDoEstagio } from '../../../../core/src/esteira/execucao.js';
import { duracao, ha } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos } from '../comum.js';
import { useDimensoes, usePolling } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { COR_DESFECHO, FUNDO_SELECAO, MARCA_TESTE, ROTULO_DESFECHO } from '../tema.js';

/** As últimas execuções da esteira (manuais e pedidas pelos loops). */
export function TelaHistorico() {
  const nav = useNavegacao();
  const { cols, rows } = useDimensoes();
  const execucoes = usePolling(() => listarExecucoes(nav.projeto), 2000);
  const [sel, setSel] = useState(0);
  const visiveis = execucoes.slice(0, Math.max(1, rows - 5));
  useInput((_input, key) => {
    if (key.escape) return nav.voltar();
    if (key.upArrow) return setSel((s) => Math.max(0, s - 1));
    if (key.downArrow) return setSel((s) => Math.min(visiveis.length - 1, s + 1));
    if (key.return && visiveis[sel]) nav.ir({ tipo: 'testes', registro: visiveis[sel] });
  });
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="testes" sub="histórico da esteira" />
      <Bloco crescer>
        {!execucoes.length && <Text color="gray">nenhuma execução registrada em .aikit/testes/</Text>}
        {visiveis.map((r, i) => (
          <Box key={r.id} backgroundColor={i === sel ? FUNDO_SELECAO : undefined}>
            <Box width={15}>
              <Text color="gray">{ha(r.inicio)}</Text>
            </Box>
            <Box width={13}>
              <Text color={COR_DESFECHO[r.desfecho]}>{ROTULO_DESFECHO[r.desfecho]}</Text>
            </Box>
            <Box width={30}>
              <Text wrap="truncate-end">{r.tipos.length ? r.tipos.map((t) => NOME_DO_TIPO[t]).join(' + ') : 'completa'}</Text>
            </Box>
            <Box width={22}>
              <Text color="gray" wrap="truncate-end">
                {r.origem}
              </Text>
            </Box>
            <Box width={9}>
              <Text color="gray">{r.commit}</Text>
            </Box>
            <Box width={9} justifyContent="flex-end">
              <Text>{r.fim ? duracao(new Date(r.fim).getTime() - new Date(r.inicio).getTime()) : '…'}</Text>
            </Box>
            <Text>
              {'  '}
              {r.estagios.map((e) => {
                const s = situacaoDoEstagio(e);
                return (
                  <Text key={e.id} color={MARCA_TESTE[s].cor}>
                    {s === 'pendente' || s === 'pulado' ? '○' : '●'}
                  </Text>
                );
              })}
            </Text>
          </Box>
        ))}
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos itens={[['↑↓', 'escolher'], ['enter', 'abrir'], ['esc', 'voltar']]} />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
