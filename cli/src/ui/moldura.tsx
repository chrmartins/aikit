import { Box, Text } from 'ink';
import type { ReactNode } from 'react';

/** Linha da moldura: nunca encolhe quando a tela aperta. */
const Fixa = ({ children }: { children: ReactNode }) => <Box flexShrink={0}>{children}</Box>;

/** ╭─ título ─────╮ (o Ink não desenha junções: a moldura é montada com texto). */
export function Topo({ cols, titulo, sub, cor = 'gray' }: { cols: number; titulo?: string; sub?: string; cor?: string }) {
  if (!titulo) return <Fixa><Text color={cor}>╭{'─'.repeat(cols - 2)}╮</Text></Fixa>;
  const extra = sub ? ` · ${sub}` : '';
  const resto = Math.max(0, cols - titulo.length - extra.length - 5);
  return (
    <Fixa>
      <Text color={cor} wrap="truncate-end">
        ╭─ <Text bold color="white">{titulo}</Text>
        {sub && <Text color="gray"> · {sub}</Text>} {'─'.repeat(resto)}╮
      </Text>
    </Fixa>
  );
}

export const Base = ({ cols, cor = 'gray' }: { cols: number; cor?: string }) => (
  <Fixa>
    <Text color={cor}>╰{'─'.repeat(cols - 2)}╯</Text>
  </Fixa>
);

/** ├──────┤, ou com junção numa coluna (├───┬───┤). */
export function Divisor({ cols, em, j = '┬', titulo, cor = 'gray' }: { cols: number; em?: number; j?: string; titulo?: string; cor?: string }) {
  if (titulo) return (
    <Fixa>
      <Text color={cor}>
        ├─ <Text bold color="white">{titulo}</Text> {'─'.repeat(Math.max(0, cols - titulo.length - 5))}┤
      </Text>
    </Fixa>
  );
  return (
    <Fixa>
      <Text color={cor}>{em == null ? `├${'─'.repeat(cols - 2)}┤` : `├${'─'.repeat(em)}${j}${'─'.repeat(cols - em - 3)}┤`}</Text>
    </Fixa>
  );
}

/**
 * Conteúdo entre as laterais │ … │. Com `crescer`, o bloco ocupa a altura que
 * sobra na tela (o conteúdo mantém a altura natural e o excesso é cortado).
 */
export const Bloco = ({ children, cor = 'gray', paddingX = 1, altura, crescer }: { children: ReactNode; cor?: string; paddingX?: number; altura?: number; crescer?: boolean }) => (
  <Box
    borderStyle="single"
    borderColor={cor}
    borderTop={false}
    borderBottom={false}
    flexDirection="column"
    paddingX={paddingX}
    height={altura}
    flexGrow={crescer ? 1 : 0}
    flexShrink={crescer ? 1 : 0}
    overflow={crescer || altura ? 'hidden' : undefined}
  >
    {crescer ? (
      <Box flexDirection="column" flexShrink={0}>
        {children}
      </Box>
    ) : (
      children
    )}
  </Box>
);

/** A tela inteira do terminal: largura e altura reais. */
export function Tela({ children, cols, rows }: { children: ReactNode; cols: number; rows: number }) {
  return (
    <Box flexDirection="column" width={cols} height={rows} overflow="hidden">
      {children}
    </Box>
  );
}
