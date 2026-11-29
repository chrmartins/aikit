import fs from 'node:fs';
import path from 'node:path';
import { Box, Text, useInput } from 'ink';
import { useEffect, useRef, useState } from 'react';
import { criarDeSpecs, NOME_VALIDO } from '../../../../core/src/loops/loops.js';
import { planejarLoop } from '../../../../core/src/loops/planejador.js';
import type { Atividade } from '../../../../core/src/loops/tipos.js';
import { hora, kebab, mensagemDeErro, til } from '../../../../core/src/util/formato.js';
import { AGENTES } from '../../../../core/src/agentes/agentes.js';
import { agentePadrao, modeloPreferido } from '../../../../core/src/agentes/preferencias.js';
import { EscolhaDeAgente, type Escolha } from '../agentes/EscolhaDeAgente.js';
import { useNavegacao } from '../App.js';
import { Atalhos, Spinner } from '../comum.js';
import { useDimensoes, useTique } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';

type Fase = 'nome' | 'origem' | 'agente' | 'objetivo' | 'pasta' | 'planejando' | 'erro';

export function NovoLoop() {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols, rows } = useDimensoes();
  const [fase, setFase] = useState<Fase>('nome');
  const [nome, setNome] = useState('');
  const [origem, setOrigem] = useState<'objetivo' | 'specs'>('objetivo');
  const [objetivo, setObjetivo] = useState('');
  const [pasta, setPasta] = useState('specs');
  const [erro, setErro] = useState<string>();
  const [escolha, setEscolha] = useState<Escolha>(() => ({ agente: agentePadrao(), modelo: modeloPreferido(agentePadrao()) }));
  const [atividades, setAtividades] = useState<Atividade[]>([]);
  const [inicio, setInicio] = useState(0);
  const controlador = useRef<AbortController | null>(null);
  const agora = useTique(1000);

  useEffect(() => () => controlador.current?.abort(), []);

  const planejar = () => {
    setFase('planejando');
    setInicio(Date.now());
    setAtividades([]);
    controlador.current = new AbortController();
    planejarLoop(projeto, nome, objetivo, {
      agente: escolha.agente,
      modelo: escolha.modelo,
      sinal: controlador.current.signal,
      aoAtividade: (a) => setAtividades((x) => [...x.slice(-12), a]),
    })
      .then(() => nav.trocar({ tipo: 'loop', nome }))
      .catch((e: unknown) => {
        setErro(mensagemDeErro(e));
        setFase('erro');
      });
  };

  const criarDePasta = () => {
    try {
      const absoluta = path.resolve(projeto.raiz, pasta);
      if (!fs.existsSync(absoluta)) throw new Error(`a pasta ${til(absoluta)} não existe`);
      criarDeSpecs(projeto, nome, absoluta, {}, escolha);
      nav.trocar({ tipo: 'loop', nome });
    } catch (e) {
      setErro(mensagemDeErro(e));
    }
  };

  useInput((input, key) => {
    if (fase === 'planejando') {
      if (key.escape) {
        controlador.current?.abort();
        setErro('planejamento cancelado');
        setFase('erro');
      }
      return;
    }
    // a escolha do agente cuida das próprias teclas
    if (fase === 'agente') return;
    if (key.escape) {
      if (fase === 'nome' || fase === 'erro') return nav.voltar();
      setErro(undefined);
      return setFase(fase === 'origem' ? 'nome' : 'agente');
    }
    if (fase === 'erro') {
      if (key.return) {
        setErro(undefined);
        setFase(origem === 'objetivo' ? 'objetivo' : 'pasta');
      }
      return;
    }
    if (fase === 'nome') {
      if (key.return) {
        if (!NOME_VALIDO.test(nome)) return setErro('use kebab-case: letras minúsculas, números e hífens (ex.: app-mobile)');
        if (fs.existsSync(path.join(projeto.aikit, 'loops', nome, 'loop.json'))) return setErro(`já existe um loop "${nome}"`);
        setErro(undefined);
        return setFase('origem');
      }
      if (key.backspace || key.delete) return setNome(nome.slice(0, -1));
      if (input && !key.ctrl && !key.meta) setNome(kebab(nome + input) + (input === '-' || input === ' ' ? '-' : ''));
      return;
    }
    if (fase === 'origem') {
      if (key.upArrow || key.downArrow || key.tab) return setOrigem(origem === 'objetivo' ? 'specs' : 'objetivo');
      if (input === 'o') return setOrigem('objetivo');
      if (input === 's') return setOrigem('specs');
      if (key.return) return setFase('agente');
      return;
    }
    if (fase === 'objetivo') {
      if (key.ctrl && input === 'd') {
        if (!objetivo.trim()) return setErro('descreva o objetivo');
        return planejar();
      }
      if (key.return) return setObjetivo(`${objetivo}\n`);
      if (key.backspace || key.delete) return setObjetivo(objetivo.slice(0, -1));
      if (input && !key.ctrl && !key.meta) setObjetivo(objetivo + input);
      return;
    }
    if (fase === 'pasta') {
      if (key.return) return criarDePasta();
      if (key.backspace || key.delete) return setPasta(pasta.slice(0, -1));
      if (input && !key.ctrl && !key.meta) setPasta(pasta + input);
    }
  });

  const cursor = <Text color="cyan">▏</Text>;
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="novo loop" sub={til(projeto.raiz)} />
      <Bloco crescer>
        <Box flexDirection="column" paddingY={1}>
          <Text>
            <Text color="gray">nome    </Text>
            <Text bold color={fase === 'nome' ? 'cyan' : undefined}>
              {nome}
            </Text>
            {fase === 'nome' && cursor}
            {fase === 'nome' && !nome && <Text color="gray"> kebab-case, vira o prefixo das specs (ex.: app-mobile)</Text>}
          </Text>
          {fase !== 'nome' && (
            <Box flexDirection="column" marginTop={1}>
              <Text color="gray">origem das etapas</Text>
              {(['objetivo', 'specs'] as const).map((o) => (
                <Text key={o} color={origem === o ? 'cyan' : 'gray'} bold={origem === o}>
                  {origem === o ? ' ❯ ' : '   '}
                  {o === 'objetivo' ? 'um objetivo: o agente estuda o repositório e propõe fases e etapas (só leitura)' : 'specs prontas: uma pasta com arquivos .md, cada um vira uma etapa'}
                </Text>
              ))}
            </Box>
          )}
          {fase === 'agente' && (
            <Box marginTop={1}>
              <EscolhaDeAgente
                ativo
                inicial={escolha}
                aoVoltar={() => setFase('origem')}
                aoConfirmar={(e) => {
                  setEscolha(e);
                  setFase(origem === 'objetivo' ? 'objetivo' : 'pasta');
                }}
              />
            </Box>
          )}
          {fase !== 'nome' && fase !== 'origem' && fase !== 'agente' && (
            <Text>
              <Text color="gray">agente  </Text>
              {AGENTES[escolha.agente].nome}
              <Text color="gray"> · {escolha.modelo || 'modelo padrão'}</Text>
            </Text>
          )}
          {(fase === 'objetivo' || ((fase === 'planejando' || fase === 'erro') && origem === 'objetivo')) && (
            <Box flexDirection="column" marginTop={1}>
              <Text color="gray">objetivo (várias linhas; ctrl+d envia)</Text>
              <Box borderStyle="round" borderColor={fase === 'objetivo' ? 'cyan' : 'gray'} paddingX={1} flexDirection="column">
                {(objetivo || ' ').split('\n').slice(-Math.max(3, rows - 18)).map((l, i, todas) => (
                  <Text key={i}>
                    {l}
                    {fase === 'objetivo' && i === todas.length - 1 && cursor}
                  </Text>
                ))}
              </Box>
            </Box>
          )}
          {(fase === 'pasta' || (fase === 'erro' && origem === 'specs')) && (
            <Box flexDirection="column" marginTop={1}>
              <Text color="gray">pasta das specs (relativa à raiz do projeto)</Text>
              <Text>
                <Text color="cyan" bold>
                  ›{' '}
                </Text>
                {pasta}
                {fase === 'pasta' && cursor}
              </Text>
              <Text color="gray">cada .md (ou subpasta com proposta.md) é uma etapa, em ordem alfabética; subpastas de specs viram fases</Text>
            </Box>
          )}
          {fase === 'planejando' && (
            <Box flexDirection="column" marginTop={1}>
              <Text color="cyan">
                <Spinner cor="cyan" /> planejando com o {AGENTES[escolha.agente].nome} · {Math.floor((agora - inicio) / 1000)}s
              </Text>
              {atividades.slice(-Math.max(2, rows - 22)).map((a, i) => (
                <Text key={i} wrap="truncate-end" color="gray">
                  {hora(a.em)} {a.ferramenta ? <Text bold color="white">{a.ferramenta.padEnd(6)}</Text> : <Text italic>Claude </Text>} {a.texto}
                </Text>
              ))}
            </Box>
          )}
          {erro && (
            <Text color="red" wrap="wrap">
              ✖ {erro}
            </Text>
          )}
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos
          itens={
            fase === 'planejando'
              ? [['esc', 'cancelar']]
              : fase === 'origem' || fase === 'agente'
                ? [['↑↓', 'escolher'], ['enter', 'seguir'], ['esc', 'voltar']]
                : fase === 'objetivo'
                  ? [['enter', 'nova linha'], ['ctrl+d', 'planejar'], ['esc', 'voltar']]
                  : fase === 'erro'
                    ? [['enter', 'tentar de novo'], ['esc', 'sair']]
                    : [['enter', 'seguir'], ['esc', 'voltar']]
          }
        />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}

