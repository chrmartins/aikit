import { Box, Text, useInput } from 'ink';
import { VERSAO } from '../../../core/src/projeto.js';
import { checarAmbiente } from '../../../core/src/status.js';
import { useNavegacao } from './App.js';
import { Atalhos } from './comum.js';
import { useDimensoes, usePolling } from './hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from './moldura.js';

export function TelaStatus() {
  const nav = useNavegacao();
  const { cols, rows } = useDimensoes();
  const checagens = usePolling(() => checarAmbiente(nav.projeto), 3000);
  useInput((input, key) => {
    if (key.escape || key.return) return nav.voltar();
  });
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="status" sub={`aikit v${VERSAO}`} />
      <Bloco crescer>
        <Box flexDirection="column" paddingY={1}>
          {checagens.map((c) => (
            <Box key={c.nome}>
              <Box width={3}>
                <Text color={c.ok ? 'green' : c.aviso ? 'yellow' : 'red'}>{c.ok ? '✔' : c.aviso ? '!' : '✖'}</Text>
              </Box>
              <Box width={22}>
                <Text bold>{c.nome}</Text>
              </Box>
              <Text color="gray" wrap="truncate-end">
                {c.detalhe}
              </Text>
            </Box>
          ))}
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos itens={[['esc', 'voltar']]} />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
