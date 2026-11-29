import { Box, Text, useInput } from 'ink';
import { useEffect, useRef, useState } from 'react';
import { duracao, mensagemDeErro } from '../../../core/src/util/formato.js';
import { executarNoShell } from '../../../core/src/util/processo.js';
import { useNavegacao } from './App.js';
import { Atalhos, Spinner } from './comum.js';
import { useDimensoes, useTique } from './hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from './moldura.js';

/** Roda uma linha de comando do projeto e mostra a saída ao vivo. */
export function TelaComando({ titulo, comando, trilha }: { titulo: string; comando: string; trilha?: string[] }) {
  const nav = useNavegacao();
  const { cols, rows } = useDimensoes();
  const [linhas, setLinhas] = useState<string[]>([]);
  const [fim, setFim] = useState<{ codigo: number | null; duracaoMs: number }>();
  const [inicio] = useState(Date.now());
  const [rolagem, setRolagem] = useState(0);
  const controlador = useRef(new AbortController());
  const agora = useTique(500);

  useEffect(() => {
    const buffer: string[] = [];
    const timer = setInterval(() => setLinhas([...buffer]), 150);
    executarNoShell(comando, {
      cwd: nav.projeto.raiz,
      sinal: controlador.current.signal,
      aoLer: (l) => {
        buffer.push(l);
        if (buffer.length > 2000) buffer.shift();
      },
    })
      .then((r) => setFim({ codigo: r.codigo, duracaoMs: r.duracaoMs }))
      .catch((e: unknown) => {
        buffer.push(mensagemDeErro(e));
        setFim({ codigo: 1, duracaoMs: 0 });
      })
      .finally(() => {
        clearInterval(timer);
        setLinhas([...buffer]);
      });
    const c = controlador.current;
    return () => {
      clearInterval(timer);
      c.abort();
    };
  }, [comando]);

  useInput((input, key) => {
    if (key.upArrow) return setRolagem((r) => Math.min(Math.max(0, linhas.length - 1), r + 1));
    if (key.downArrow) return setRolagem((r) => Math.max(0, r - 1));
    if (!fim) {
      if (input === 'c' || key.escape) controlador.current.abort();
      return;
    }
    if (key.escape || key.return) return nav.voltar();
  });

  const altura = Math.max(3, rows - 7);
  const ate = Math.max(0, linhas.length - rolagem);
  const ok = fim?.codigo === 0;
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo={titulo} sub={trilha?.slice(1, -1).join(' › ')} />
      <Bloco>
        <Box justifyContent="space-between">
          <Text wrap="truncate-end">
            {!fim ? (
              <Text color="cyan">
                <Spinner cor="cyan" /> executando{' '}
              </Text>
            ) : ok ? (
              <Text color="green" bold>
                ✔ concluído{' '}
              </Text>
            ) : (
              <Text color="red" bold>
                ✘ falhou (código {fim.codigo}){' '}
              </Text>
            )}
            <Text color="gray">$ {comando}</Text>
          </Text>
          <Text bold>{duracao(fim ? fim.duracaoMs : agora - inicio)}</Text>
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco crescer>
        {linhas.slice(Math.max(0, ate - altura), ate).map((l, i) => (
          <Text key={i} wrap="truncate-end" color={/\b(fail|error|erro|falhou)/i.test(l) ? 'red' : /\b(warn|aviso)/i.test(l) ? 'yellow' : undefined}>
            {l || ' '}
          </Text>
        ))}
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos itens={fim ? [['enter', 'voltar'], ['esc', 'voltar'], ['↑↓', 'rolar']] : [['c', 'cancelar'], ['↑↓', 'rolar']]} />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
