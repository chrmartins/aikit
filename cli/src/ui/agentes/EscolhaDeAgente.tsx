import { Box, Text, useInput } from 'ink';
import { useMemo, useState } from 'react';
import { AGENTES, type IdAgente } from '../../../../core/src/agentes/agentes.js';
import { detectarAgentes } from '../../../../core/src/agentes/preferencias.js';

export interface Escolha {
  agente: IdAgente;
  /** Vazio = o modelo padrão do agente. */
  modelo: string;
}

const OUTRO = '__outro__';

/**
 * Escolha do agente de IA (só os instalados) e do modelo dele: o padrão do
 * agente, um dos sugeridos ou qualquer outro nome digitado.
 */
export function EscolhaDeAgente({
  ativo,
  inicial,
  aoConfirmar,
  aoVoltar,
}: {
  ativo: boolean;
  inicial: Escolha;
  aoConfirmar: (e: Escolha) => void;
  aoVoltar: () => void;
}) {
  // a versão de cada agente custa um processo: pergunta uma vez só
  const agentes = useMemo(() => detectarAgentes(true), []);
  const [etapa, setEtapa] = useState<'agente' | 'modelo'>('agente');
  const [foco, setFoco] = useState(Math.max(0, agentes.findIndex((a) => a.id === inicial.agente)));
  const agente = agentes[foco];
  const sugeridos = AGENTES[agente.id].modelos.map((m) => m.id);
  const opcoes = ['', ...sugeridos, OUTRO];
  const inicialDoModelo = (id: IdAgente) => (id === inicial.agente ? inicial.modelo : '');
  const [modelo, setModelo] = useState(inicial.modelo);
  const [focoModelo, setFocoModelo] = useState(0);
  const digitando = opcoes[focoModelo] === OUTRO;

  const abrirModelos = () => {
    const m = inicialDoModelo(agente.id);
    setModelo(m);
    const i = ['', ...sugeridos].indexOf(m);
    setFocoModelo(i >= 0 ? i : opcoes.length - 1);
    setEtapa('modelo');
  };

  useInput(
    (input, key) => {
      if (etapa === 'agente') {
        if (key.escape) return aoVoltar();
        if (key.upArrow) return setFoco((f) => (f + agentes.length - 1) % agentes.length);
        if (key.downArrow) return setFoco((f) => (f + 1) % agentes.length);
        if (key.return && agente.instalado) return abrirModelos();
        return;
      }
      if (key.escape) return setEtapa('agente');
      if (key.upArrow) return setFocoModelo((f) => (f + opcoes.length - 1) % opcoes.length);
      if (key.downArrow) return setFocoModelo((f) => (f + 1) % opcoes.length);
      if (key.return) return aoConfirmar({ agente: agente.id, modelo: digitando ? modelo.trim() : opcoes[focoModelo] });
      if (!digitando) return;
      if (key.backspace || key.delete) return setModelo(modelo.slice(0, -1));
      if (input && !key.ctrl && !key.meta && !/\s/.test(input)) setModelo(modelo + input);
    },
    { isActive: ativo },
  );

  return (
    <Box flexDirection="column">
      <Text color="gray">agente de IA</Text>
      {agentes.map((a, i) => {
        const marcado = i === foco;
        return (
          <Box key={a.id}>
            <Text color={marcado ? 'cyan' : 'gray'}>{marcado ? ' ❯ ' : '   '}</Text>
            <Box width={18}>
              <Text bold={marcado} color={!a.instalado ? 'gray' : marcado ? 'cyan' : undefined}>
                {a.nome}
              </Text>
            </Box>
            <Text color={a.instalado ? 'green' : 'gray'} wrap="truncate-end">
              {a.instalado ? `✔ ${a.versao ?? 'instalado'}` : `não instalado · ${a.instalar}`}
            </Text>
          </Box>
        );
      })}
      {etapa === 'modelo' && (
        <Box flexDirection="column" marginTop={1}>
          <Text color="gray">modelo do {agente.nome}</Text>
          {opcoes.map((o, i) => {
            const marcado = i === focoModelo;
            const descricao = AGENTES[agente.id].modelos.find((m) => m.id === o)?.descricao;
            return (
              <Text key={o || 'padrao'} color={marcado ? 'cyan' : undefined} bold={marcado}>
                {marcado ? ' ❯ ' : '   '}
                {o === '' ? 'padrão do agente' : o === OUTRO ? 'outro: ' : o}
                {o === OUTRO && (
                  <>
                    <Text color="white">{modelo}</Text>
                    {marcado && <Text color="cyan">▏</Text>}
                  </>
                )}
                {descricao && <Text color="gray"> · {descricao}</Text>}
              </Text>
            );
          })}
        </Box>
      )}
      {etapa === 'agente' && !agente.instalado && <Text color="yellow">instale o {agente.nome} para usá-lo nesta máquina</Text>}
    </Box>
  );
}
