import { Box, Text, useInput } from 'ink';
import { useEffect, useRef, useState } from 'react';
import { AGENTES } from '../../../../core/src/agentes/agentes.js';
import { agentePadrao } from '../../../../core/src/agentes/preferencias.js';
import type { Atividade } from '../../../../core/src/loops/tipos.js';
import { aprendizadosDosLoops, consolidarMemoria, gerarSkills, type ResultadoDeMemoria } from '../../../../core/src/memoria/geracao.js';
import { listarSkills, pastaDeSkillsDoAgente } from '../../../../core/src/memoria/skills.js';
import { hora, mensagemDeErro } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos, Spinner } from '../comum.js';
import { useDimensoes, usePolling, useTique } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';

type Rodando = { tipo: 'gerar' | 'consolidar'; inicio: number };

/** A memória do projeto: as skills e os aprendizados dos loops, com gerar e consolidar. */
export function TelaMemoria() {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols, rows } = useDimensoes();
  const skills = usePolling(() => listarSkills(projeto.raiz), 2000);
  const aprendizados = usePolling(() => aprendizadosDosLoops(projeto), 2000);
  const [rodando, setRodando] = useState<Rodando>();
  const [atividades, setAtividades] = useState<Atividade[]>([]);
  const [resultado, setResultado] = useState<ResultadoDeMemoria>();
  const [erro, setErro] = useState<string>();
  const controlador = useRef<AbortController | null>(null);
  const agora = useTique(1000);
  const agente = AGENTES[agentePadrao()];

  useEffect(() => () => controlador.current?.abort(), []);

  const rodar = (tipo: Rodando['tipo']) => {
    if (tipo === 'consolidar' && !aprendizados.length) return setErro('nenhum loop tem aprendizados para consolidar');
    setErro(undefined);
    setResultado(undefined);
    setAtividades([]);
    setRodando({ tipo, inicio: Date.now() });
    controlador.current = new AbortController();
    const o = { sinal: controlador.current.signal, aoAtividade: (a: Atividade) => setAtividades((x) => [...x.slice(-12), a]) };
    (tipo === 'gerar' ? gerarSkills(projeto, o) : consolidarMemoria(projeto, o))
      .then(setResultado)
      .catch((e: unknown) => setErro(mensagemDeErro(e)))
      .finally(() => setRodando(undefined));
  };

  useInput((input, key) => {
    if (rodando) {
      if (key.escape) controlador.current?.abort();
      return;
    }
    if (key.escape) return nav.voltar();
    if (input === 'g') return rodar('gerar');
    if (input === 'c') return rodar('consolidar');
  });

  const espacoDaLista = Math.max(3, rows - 16);
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="memória do projeto" sub={`skills em ${pastaDeSkillsDoAgente(agentePadrao())}`} />
      <Bloco crescer>
        <Box flexDirection="column" paddingY={1}>
          <Text color="gray" wrap="wrap">
            As skills ensinam "como fazemos aqui" a qualquer agente; os aprendizados são o que as sessões dos loops descobriram.
          </Text>
          <Text> </Text>
          <Text bold>skills ({skills.length})</Text>
          {!skills.length && <Text color="gray">nenhuma ainda · [g] gera a partir do código</Text>}
          {skills.slice(0, Math.ceil(espacoDaLista / 2)).map((s) => (
            <Box key={s.arquivo}>
              <Text color={s.problemas.length ? 'yellow' : 'green'}>{s.problemas.length ? ' ! ' : ' ✔ '}</Text>
              <Box width={28} flexShrink={0}>
                <Text bold wrap="truncate-end">
                  {s.nome}
                </Text>
              </Box>
              <Text color="gray" wrap="truncate-end">
                {s.problemas.length ? s.problemas.join('; ') : s.descricao}
              </Text>
            </Box>
          ))}
          <Text> </Text>
          <Text bold>aprendizados dos loops</Text>
          {!aprendizados.length && <Text color="gray">nenhum ainda · os loops anotam o que descobrem enquanto rodam</Text>}
          {aprendizados.slice(0, Math.floor(espacoDaLista / 2)).map((a) => (
            <Text key={a.loop} wrap="truncate-end">
              <Text bold>{`   ${a.loop}`.padEnd(30)}</Text>
              <Text color="cyan">{String(a.linhas.length).padStart(3)}</Text>
              <Text color="gray"> · última: {a.linhas[a.linhas.length - 1]?.replace(/^\s*[-*]\s*/, '')}</Text>
            </Text>
          ))}
          {rodando && (
            <Box flexDirection="column" marginTop={1}>
              <Text color="cyan">
                <Spinner cor="cyan" /> {rodando.tipo === 'gerar' ? 'gerando as skills' : 'consolidando os aprendizados'} com o {agente.nome} ·{' '}
                {Math.floor((agora - rodando.inicio) / 1000)}s
              </Text>
              {atividades.slice(-4).map((a, i) => (
                <Text key={i} color="gray" wrap="truncate-end">
                  {hora(a.em)} {a.ferramenta ? <Text bold color="white">{a.ferramenta.padEnd(6)}</Text> : <Text italic>agente </Text>} {a.texto}
                </Text>
              ))}
            </Box>
          )}
          {resultado && (
            <Box flexDirection="column" marginTop={1}>
              {resultado.criadas.map((c) => (
                <Text key={c} color="green">
                  + {c}
                </Text>
              ))}
              {resultado.atualizadas.map((c) => (
                <Text key={c} color="cyan">
                  ~ {c}
                </Text>
              ))}
              {resultado.resumo && <Text wrap="wrap">{resultado.resumo}</Text>}
              <Text color="gray">as skills ficaram sem commit: revise e versione quando estiverem boas</Text>
            </Box>
          )}
          {erro && <Text color="red">✖ {erro}</Text>}
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos itens={rodando ? [['esc', 'cancelar']] : [['g', 'gerar skills do código'], ['c', 'consolidar aprendizados'], ['esc', 'voltar']]} />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
