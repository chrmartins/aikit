import { Box, Text } from 'ink';
import { useState } from 'react';
import { AGENTES } from '../../../../core/src/agentes/agentes.js';
import { agentePadrao, arquivoDePreferencias, modeloPreferido, preferir } from '../../../../core/src/agentes/preferencias.js';
import { til } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos } from '../comum.js';
import { useDimensoes } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { EscolhaDeAgente } from './EscolhaDeAgente.js';

/** O agente e o modelo preferidos desta máquina (valem para os loops novos). */
export function TelaAgente() {
  const nav = useNavegacao();
  const { cols, rows } = useDimensoes();
  const [salvo, setSalvo] = useState<string>();
  const agente = agentePadrao();
  return (
    <Tela cols={cols} rows={rows}>
      <Topo cols={cols} titulo="agente de IA" sub="preferência desta máquina" />
      <Bloco crescer>
        <Box flexDirection="column" paddingY={1}>
          <Text color="gray" wrap="wrap">
            Os loops novos usam este agente e este modelo. Cada loop guarda os seus e pode trocar depois (aikit loops:agente).
          </Text>
          <Text> </Text>
          <EscolhaDeAgente
            ativo
            inicial={{ agente, modelo: modeloPreferido(agente) }}
            aoVoltar={nav.voltar}
            aoConfirmar={(e) => {
              preferir(e.agente, e.modelo);
              setSalvo(`preferido: ${AGENTES[e.agente].nome}${e.modelo ? ` · ${e.modelo}` : ' · modelo padrão'}`);
            }}
          />
          {salvo && (
            <Box marginTop={1} flexDirection="column">
              <Text color="green">✔ {salvo}</Text>
              <Text color="gray">gravado em {til(arquivoDePreferencias())} · esc volta</Text>
            </Box>
          )}
        </Box>
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos itens={[['↑↓', 'escolher'], ['enter', 'seguir / salvar'], ['esc', 'voltar']]} />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
