import { Box, Text, useInput } from 'ink';
import { useMemo, useState } from 'react';
import { criarConfigDoProjeto } from '../../../../core/src/config.js';
import { VERSAO } from '../../../../core/src/projeto.js';
import { til } from '../../../../core/src/util/formato.js';
import { branchDoProjeto } from '../../../../core/src/repositorios.js';
import type { Projeto } from '../../../../core/src/projeto.js';
import { useNavegacao } from '../App.js';
import { Realce } from '../comum.js';
import { useDimensoes, usePolling } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { CINZA_APAGADO, DEGRADE, FUNDO_SELECAO } from '../tema.js';
import { casa, termosDe } from './busca.js';
import { type Grupo, type ItemMenu, montarMenu, type Parte } from './itens.js';
import { fatiasDoDegrade, LOGO } from './logo.js';

function Cabecalho({ grande, projeto, largura }: { grande: boolean; projeto: Projeto; largura: number }) {
  const raiz = projeto.raiz;
  const branch = branchDoProjeto(projeto) || undefined;
  const caminho = til(raiz);
  const cabe = Math.max(12, largura - (branch ? branch.length + 8 : 2));
  const pasta = caminho.length > cabe ? `…${caminho.slice(caminho.length - cabe + 1)}` : caminho;
  return (
    <Box flexDirection="column" paddingX={grande ? 1 : 0} paddingY={grande ? 1 : 0}>
      <Box justifyContent="space-between" alignItems="flex-end">
        {grande ? (
          <Box flexDirection="column">
            {LOGO.map((linha) => (
              <Text key={linha}>
                {fatiasDoDegrade(linha, DEGRADE).map((f, i) => (
                  <Text key={i} color={f.cor}>
                    {f.texto}
                  </Text>
                ))}
              </Text>
            ))}
          </Box>
        ) : (
          <Text bold>
            {fatiasDoDegrade('D E V K I T', DEGRADE, 1).map((f, i) => (
              <Text key={i} color={f.cor}>
                {f.texto}
              </Text>
            ))}
            <Text color="gray">   loops em grafo · esteira de testes</Text>
          </Text>
        )}
        <Text color="gray">v{VERSAO}</Text>
      </Box>
      <Text wrap="truncate-end">
        {pasta}
        {branch && (
          <>
            <Text color="gray">   ⎇ </Text>
            <Text color="cyan">{branch}</Text>
          </>
        )}
      </Text>
    </Box>
  );
}

function Trilha({ partes }: { partes: string[] }) {
  return (
    <Box justifyContent="space-between">
      <Text>
        {partes.map((p, i) => (
          <Text key={p + i}>
            {i > 0 && <Text color="gray"> › </Text>}
            <Text bold={i === partes.length - 1} color={i < partes.length - 1 ? 'gray' : undefined}>
              {p}
            </Text>
          </Text>
        ))}
      </Text>
      <Text color="gray">esc voltar</Text>
    </Box>
  );
}

function Busca({ consulta, total }: { consulta: string; total: number }) {
  if (!consulta) return <Text color="gray">› digite para buscar</Text>;
  return (
    <Box justifyContent="space-between">
      <Text>
        <Text color="cyan" bold>
          ›{' '}
        </Text>
        <Text bold>{consulta}</Text>
        <Text color="cyan">▏</Text>
      </Text>
      <Text color="gray">
        {total} {total === 1 ? 'resultado' : 'resultados'} · esc limpa
      </Text>
    </Box>
  );
}

const Etiqueta = ({ partes, compacta }: { partes: Parte[]; compacta: boolean }) => (
  <Text>
    {partes.map((p, i) => (
      <Text key={i}>
        {i > 0 && <Text color="gray"> · </Text>}
        <Text color={p.cor}>{compacta ? p.texto.split(' ').slice(0, 2).join(' ') : p.texto}</Text>
      </Text>
    ))}
  </Text>
);

function Item({ item, ativo, termos, largo }: { item: ItemMenu; ativo: boolean; termos: string[]; largo: boolean }) {
  const off = !!item.indisponivel;
  const largNome = largo ? 22 : 19;
  return (
    <Box backgroundColor={ativo ? FUNDO_SELECAO : undefined}>
      <Text>
        {' '}
        <Text color="cyan" bold>
          {ativo ? '❯' : ' '}
        </Text>{' '}
      </Text>
      <Box width={largNome} flexShrink={0}>
        <Text wrap="truncate-end" bold={ativo} color={off ? CINZA_APAGADO : ativo ? 'cyan' : undefined}>
          <Realce texto={item.nome} termos={termos} />
        </Text>
      </Box>
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate-end" color={off ? CINZA_APAGADO : ativo ? undefined : 'gray'}>
          <Realce texto={item.descricao} termos={termos} />
        </Text>
      </Box>
      <Box flexShrink={0} marginLeft={1}>
        {off ? <Text color={CINZA_APAGADO}>{item.indisponivel}</Text> : item.etiqueta && <Etiqueta partes={item.etiqueta} compacta={!largo} />}
        {item.submenu && <Text color="gray">{item.etiqueta || off ? '  ›' : '›'}</Text>}
      </Box>
    </Box>
  );
}

type LinhaDoMenu = { chave: string; no: React.ReactNode; item?: string };

/** Grupos e itens como linhas, para rolar quando não cabem na altura. */
function linhasDoMenu(grupos: Grupo[], soltos: ItemMenu[], selId: string | undefined, termos: string[], largo: boolean): LinhaDoMenu[] {
  const linhas: LinhaDoMenu[] = [];
  grupos.forEach((g, i) => {
    if (i > 0) linhas.push({ chave: `${g.id}-esp`, no: <Text> </Text> });
    linhas.push({
      chave: g.id,
      no: (
        <Text color="gray" bold>
          <Realce texto={g.titulo.toUpperCase()} termos={termos} />
        </Text>
      ),
    });
    for (const it of g.itens) linhas.push({ chave: `${g.id}/${it.id}`, item: it.id, no: <Item item={it} ativo={it.id === selId} termos={termos} largo={largo} /> });
  });
  for (const it of soltos) {
    linhas.push({ chave: `${it.id}-esp`, no: <Text> </Text> });
    linhas.push({ chave: it.id, item: it.id, no: <Item item={it} ativo={it.id === selId} termos={termos} largo={largo} /> });
  }
  return linhas;
}

function ListaDoMenu({ linhas, selId, termos, altura }: { linhas: LinhaDoMenu[]; selId?: string; termos: string[]; altura: number }) {
  if (!linhas.length && termos.length)
    return (
      <Box flexDirection="column" paddingY={1} paddingX={1}>
        <Text color="gray">Nada encontrado para "{termos.join(' ')}".</Text>
        <Text color="gray">Tente o nome de um grupo, como "dados" ou "infra".</Text>
      </Box>
    );
  const cabem = Math.max(3, altura);
  let visiveis = linhas;
  let acima = 0;
  let abaixo = 0;
  if (linhas.length > cabem) {
    // mantém o item selecionado (e o título do grupo dele) à vista
    const i = Math.max(0, linhas.findIndex((l) => l.item === selId));
    const inicio = Math.max(0, Math.min(i - Math.floor(cabem / 2), linhas.length - cabem));
    visiveis = linhas.slice(inicio, inicio + cabem);
    acima = inicio;
    abaixo = linhas.length - inicio - cabem;
  }
  return (
    <Box flexDirection="column" paddingY={1}>
      {visiveis.map((l, k) =>
        k === 0 && acima ? (
          <Text key="acima" color="gray">
            {'   '}↑ mais {acima} linha(s)
          </Text>
        ) : k === visiveis.length - 1 && abaixo ? (
          <Text key="abaixo" color="gray">
            {'   '}↓ mais {abaixo} linha(s)
          </Text>
        ) : (
          <Box key={l.chave}>{l.no}</Box>
        ),
      )}
    </Box>
  );
}

const ATALHOS = {
  raiz: [['↑↓', 'navegar'], ['enter', 'abrir'], ['digite', 'para buscar'], ['esc', 'sair']],
  submenu: [['↑↓', 'navegar'], ['enter', 'executar'], ['esc', 'voltar']],
  busca: [['↑↓', 'navegar'], ['enter', 'abrir'], ['esc', 'limpar busca'], ['⌫', 'apagar']],
} as const;

export function TelaMenu({ submenu }: { submenu?: string }) {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols: largura, rows } = useDimensoes();
  const cols = largura;
  const [consulta, setConsulta] = useState('');
  const [selId, setSelId] = useState<string>();
  const [aviso, setAviso] = useState<string>();
  const [versao, setVersao] = useState(0);
  const menu = usePolling(() => montarMenu(projeto, submenu), 2000, [submenu, versao]);
  const termos = termosDe(consulta);

  const grupos = useMemo(
    () => menu.grupos.map((g) => ({ ...g, itens: g.itens.filter((it) => casa(it, g, termos)) })).filter((g) => g.itens.length),
    [menu, consulta],
  );
  const soltos = consulta ? [] : menu.soltos;
  const itens = [...grupos.flatMap((g) => g.itens), ...soltos];
  const navegaveis = itens.filter((it) => !it.indisponivel);
  const atual = navegaveis.find((it) => it.id === selId) ?? navegaveis[0];

  const mover = (passo: number) => {
    const i = atual ? navegaveis.indexOf(atual) : 0;
    const n = navegaveis.length;
    if (n) setSelId(navegaveis[(i + passo + n) % n].id);
  };

  const abrir = (it?: ItemMenu) => {
    if (!it || it.indisponivel) return;
    if (it.destino === 'sair') return it.id === 'voltar' ? nav.voltar() : nav.sair();
    if (it.destino === 'init') {
      void criarConfigDoProjeto(projeto).then((r) => setAviso(r.descricao));
      setVersao((v) => v + 1);
      return;
    }
    nav.ir(it.destino);
  };

  useInput((input, key) => {
    if (key.upArrow) return mover(-1);
    if (key.downArrow) return mover(1);
    if (key.return) return abrir(atual);
    if (key.escape) {
      if (consulta) return setConsulta('');
      // sem busca: no submenu volta; no menu principal fecha a ferramenta
      return submenu ? nav.voltar() : nav.sair();
    }
    if (key.backspace || key.delete) return setConsulta(consulta.slice(0, -1));
    if (input && !key.ctrl && !key.meta && !key.tab && input >= ' ') setConsulta(consulta + input);
  });

  const modo = consulta ? 'busca' : submenu ? 'submenu' : 'raiz';
  const largo = cols >= 100;
  const linhas = linhasDoMenu(grupos, soltos, atual?.id, termos, largo);
  // topo, divisores, busca, rodapé e base + a folga da lista. O logo grande é o padrão (a lista rola
  // embaixo dele); só vira uma linha quando o terminal é pequeno demais para ele e algumas linhas da lista
  const fixas = 7 + (submenu ? 2 : 0) + 2;
  const grande = cols >= 60 && rows - fixas - 9 >= 3;
  const alturaDaLista = rows - fixas - (grande ? 9 : 2);
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} />
      <Bloco>
        <Cabecalho grande={grande} projeto={projeto} largura={cols - 6} />
      </Bloco>
      <Divisor cols={cols} />
      {submenu && (
        <>
          <Bloco>
            <Trilha partes={['Menu principal', ...menu.titulo.split(' › ')]} />
          </Bloco>
          <Divisor cols={cols} />
        </>
      )}
      <Bloco>
        <Busca consulta={consulta} total={itens.length} />
      </Bloco>
      <Divisor cols={cols} />
      <Bloco crescer>
        <ListaDoMenu linhas={linhas} selId={atual?.id} termos={termos} altura={alturaDaLista} />
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Box justifyContent="space-between">
          <Text wrap="truncate-end">
            {ATALHOS[modo].map(([tecla, rotulo], i) => (
              <Text key={tecla}>
                {i > 0 && <Text color="gray"> · </Text>}
                <Text bold>{tecla}</Text>
                <Text color="gray"> {rotulo}</Text>
              </Text>
            ))}
          </Text>
          {aviso && <Text color="green">{aviso}</Text>}
        </Box>
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
