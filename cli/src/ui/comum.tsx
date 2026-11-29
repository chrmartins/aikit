import { Box, Text } from 'ink';
import { useEffect, useState } from 'react';
import type { Situacao } from '../../../core/src/loops/tipos.js';
import { normalizar } from './menu/busca.js';
import { MARCA } from './tema.js';

const QUADROS = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];

export function Spinner({ cor }: { cor?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % QUADROS.length), 90);
    return () => clearInterval(t);
  }, []);
  return <Text color={cor}>{QUADROS[i]}</Text>;
}

export const Marcador = ({ s, girar = true }: { s: Situacao; girar?: boolean }) =>
  s === 'rodando' && girar ? <Spinner cor="cyan" /> : <Text color={MARCA[s].cor}>{MARCA[s].icone}</Text>;

/** ████▓▓░░░░ — verde o que terminou, cor do status o que está em andamento. */
export function Barra({ feitas, total, largura, cor = 'cyan', atual = 0 }: { feitas: number; total: number; largura: number; cor?: string; atual?: number }) {
  const l = Math.max(4, largura);
  const ok = total ? Math.round((feitas / total) * l) : 0;
  const andamento = total ? Math.min(l - ok, Math.round(((feitas + atual) / total) * l) - ok) : 0;
  return (
    <Text>
      <Text color="green">{'█'.repeat(ok)}</Text>
      <Text color={cor}>{'▓'.repeat(Math.max(0, andamento))}</Text>
      <Text color="gray">{'░'.repeat(Math.max(0, l - ok - Math.max(0, andamento)))}</Text>
    </Text>
  );
}

export function MiniBarra({ feitas, total, largura = 10, cor = 'cyan' }: { feitas: number; total: number; largura?: number; cor?: string }) {
  const ok = total ? Math.round((feitas / total) * largura) : 0;
  return (
    <Text>
      <Text color={cor}>{'█'.repeat(ok)}</Text>
      <Text color="gray">{'░'.repeat(largura - ok)}</Text>
    </Text>
  );
}

/** [p] pausar   [l] logs … */
export function Atalhos({ itens, estilo = 'colchete' }: { itens: [string, string][]; estilo?: 'colchete' | 'ponto' }) {
  return (
    <Text wrap="truncate-end">
      {itens.map(([tecla, rotulo], i) => (
        <Text key={tecla + rotulo}>
          {i > 0 && <Text color="gray">{estilo === 'ponto' ? ' · ' : '  '}</Text>}
          <Text bold>{estilo === 'colchete' ? `[${tecla}]` : tecla}</Text>
          <Text color="gray"> {rotulo}</Text>
        </Text>
      ))}
    </Text>
  );
}

/** Sublinha (ou pinta) os trechos que casaram com os termos da busca. */
export function Realce({ texto, termos, fundo }: { texto: string; termos: string[]; fundo?: boolean }) {
  if (!termos.length) return <>{texto}</>;
  const base = normalizar(texto);
  const marca = new Array<boolean>(texto.length).fill(false);
  for (const t of termos) {
    if (!t) continue;
    for (let i = base.indexOf(t); i >= 0; i = base.indexOf(t, i + 1)) for (let k = i; k < i + t.length; k++) marca[k] = true;
  }
  const partes: { t: string; m: boolean }[] = [];
  for (let i = 0; i < texto.length; i++) {
    const ultimo = partes[partes.length - 1];
    if (ultimo && ultimo.m === marca[i]) ultimo.t += texto[i];
    else partes.push({ t: texto[i], m: marca[i] });
  }
  return (
    <>
      {partes.map((p, i) =>
        p.m ? (
          <Text key={i} underline={!fundo} backgroundColor={fundo ? '#b8860b' : undefined} color={fundo ? 'black' : undefined}>
            {p.t}
          </Text>
        ) : (
          <Text key={i}>{p.t}</Text>
        ),
      )}
    </>
  );
}

/** Linha "rótulo  valor" alinhada. */
export const Campo = ({ rotulo, largura = 9, children }: { rotulo: string; largura?: number; children: React.ReactNode }) => (
  <Box>
    <Box width={largura} flexShrink={0}>
      <Text color="gray">{rotulo}</Text>
    </Box>
    <Box flexGrow={1}>
      <Text wrap="truncate-end">{children}</Text>
    </Box>
  </Box>
);
