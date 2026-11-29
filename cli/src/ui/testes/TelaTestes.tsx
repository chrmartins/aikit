import path from 'node:path';
import { Box, Text, useInput } from 'ink';
import { useEffect, useRef, useState } from 'react';
import { estagiosDaEsteira, lerConfig, NOME_DO_TIPO, TIPOS_DE_TESTE, type TipoDeTeste } from '../../../../core/src/config.js';
import {
  type EstagioExecutado,
  executarEsteira,
  listarExecucoes,
  novoRegistro,
  passosDoEstagio,
  type RegistroDeTeste,
  type SuiteExecutada,
  situacaoDoEstagio,
} from '../../../../core/src/esteira/execucao.js';
import { lerTexto } from '../../../../core/src/util/arquivos.js';
import { duracao, duracaoCurta, ha, mensagemDeErro, til } from '../../../../core/src/util/formato.js';
import { useNavegacao } from '../App.js';
import { Atalhos, Barra, Spinner } from '../comum.js';
import { useDimensoes, useTique } from '../hooks.js';
import { Base, Bloco, Divisor, Tela, Topo } from '../moldura.js';
import { COR_DESFECHO, MARCA_TESTE, ROTULO_DESFECHO } from '../tema.js';

const Marcador = ({ s }: { s: SuiteExecutada['situacao'] }) =>
  s === 'rodando' ? <Spinner cor="cyan" /> : <Text color={MARCA_TESTE[s].cor}>{MARCA_TESTE[s].icone}</Text>;

const nomeCompleto = (e: EstagioExecutado, s: SuiteExecutada) => `${e.nome} · ${s.nome}`;

function Progresso({ r, cols }: { r: RegistroDeTeste; cols: number }) {
  const agora = useTique(500);
  const todas = r.estagios.flatMap(passosDoEstagio);
  const feitas = todas.filter((s) => s.situacao === 'ok' || s.situacao === 'aviso').length;
  const rodando = r.estagios.flatMap((e) => passosDoEstagio(e).filter((s) => s.situacao === 'rodando').map((s) => ({ e, s })));
  const cor = COR_DESFECHO[r.desfecho];
  const fim = r.fim ? new Date(r.fim).getTime() : agora;
  const proximo = r.estagios.find((e) => situacaoDoEstagio(e) === 'pendente');
  return (
    <Box flexDirection="column" borderStyle="round" borderColor={cor} paddingX={1} width={cols}>
      <Box justifyContent="space-between">
        <Text wrap="truncate-end">
          {r.desfecho === 'executando' ? (
            <Text color="cyan" bold>
              <Spinner cor="cyan" /> TESTANDO{' '}
            </Text>
          ) : (
            <Text color={cor} bold>
              {ROTULO_DESFECHO[r.desfecho].toUpperCase()}{' '}
            </Text>
          )}
          <Text color="gray">
            {'  '}
            {r.tipos.length ? r.tipos.map((t) => NOME_DO_TIPO[t]).join(' + ') : 'esteira completa'} · {r.branch} @ {r.commit} · {r.origem}
          </Text>
        </Text>
        <Text>
          <Text color="gray">tempo </Text>
          <Text bold>{duracao(fim - new Date(r.inicio).getTime())}</Text>
        </Text>
      </Box>
      <Box>
        <Barra feitas={feitas} total={todas.length} atual={rodando.length} largura={cols - 32} cor={cor} />
        <Text bold>
          {'  '}
          {feitas} de {todas.length} passos
        </Text>
        <Text color="gray"> · {todas.length ? Math.round((feitas / todas.length) * 100) : 0}%</Text>
      </Box>
      {r.desfecho === 'executando' ? (
        <Box justifyContent="space-between">
          <Text wrap="truncate-end">
            <Text color="gray">agora   </Text>
            {rodando.map(({ e, s }, i) => (
              <Text key={e.id + s.id}>
                {i > 0 && <Text color="gray">  +  </Text>}
                <Text bold>{e.nome}</Text>
                <Text color="cyan"> · {s.nome}</Text>
              </Text>
            ))}
          </Text>
          {proximo && <Text color="gray">depois: {proximo.nome}</Text>}
        </Box>
      ) : (
        <Text color={cor} wrap="truncate-end">
          {r.mensagem ?? (r.desfecho === 'avisos' ? `${r.avisos.length} aviso(s) abaixo` : 'todos os testes passaram')}
        </Text>
      )}
      <Text wrap="truncate-end">
        <Text color="gray">estágios </Text>
        {r.estagios.map((e, i) => {
          const s = situacaoDoEstagio(e);
          return (
            <Text key={e.id}>
              {i > 0 && <Text color="gray"> → </Text>}
              <Text dimColor={s === 'pendente' || s === 'pulado'}>{e.nome.toLowerCase()} </Text>
              <Marcador s={s} />
            </Text>
          );
        })}
      </Text>
    </Box>
  );
}

type Linha = {
  chave: string;
  tipo: 'estagio' | 'suite';
  numero?: number;
  nome: string;
  situacao: SuiteExecutada['situacao'];
  detalhe?: string;
  duracaoMs?: number;
  inicio?: number;
  galho?: string;
  guia?: 'inicio' | 'meio' | 'fim';
  guiaAtiva?: boolean;
};

function achatar(r: RegistroDeTeste): Linha[] {
  const linhas: Linha[] = [];
  r.estagios.forEach((e, i) => {
    const s = situacaoDoEstagio(e);
    const passos = passosDoEstagio(e);
    const prontas = e.suites.filter((x) => x.situacao === 'ok' || x.situacao === 'aviso').length;
    const inicio = Math.min(...passos.map((x) => x.inicio ?? Number.POSITIVE_INFINITY));
    const fim = Math.max(...passos.map((x) => x.fim ?? 0));
    const ativa = s === 'rodando';
    linhas.push({
      chave: e.id,
      tipo: 'estagio',
      numero: i + 1,
      nome: `${e.nome}  ${NOME_DO_TIPO[e.tipo] === e.nome.toLowerCase() ? '' : `(${NOME_DO_TIPO[e.tipo]})`}`.trim(),
      situacao: s,
      detalhe: s === 'pulado' ? undefined : `${prontas}/${e.suites.length} ${e.paralelo ? 'em paralelo' : 'suítes'}`,
      duracaoMs: Number.isFinite(inicio) && !ativa && fim ? fim - inicio : undefined,
      inicio: ativa && Number.isFinite(inicio) ? inicio : undefined,
      guia: e.paralelo ? 'inicio' : undefined,
      guiaAtiva: ativa,
    });
    passos.forEach((x, k) => {
      const ultima = k === passos.length - 1;
      const dentroDoParalelo = e.paralelo && e.suites.includes(x);
      linhas.push({
        chave: `${e.id}/${x.id}`,
        tipo: 'suite',
        nome: x.nome,
        situacao: x.situacao,
        detalhe: x.detalhe,
        duracaoMs: x.duracaoMs,
        inicio: x.situacao === 'rodando' ? x.inicio : undefined,
        galho: ultima ? '└' : '├',
        guia: dentroDoParalelo ? (x === e.suites[e.suites.length - 1] ? 'fim' : 'meio') : undefined,
        guiaAtiva: ativa,
      });
    });
  });
  return linhas;
}

function ListaDeEstagios({ r, cols, altura }: { r: RegistroDeTeste; cols: number; altura: number }) {
  const agora = useTique(1000);
  const linhas = achatar(r);
  const foco = linhas.findIndex((l) => l.situacao === 'rodando' || l.situacao === 'falhou');
  const inicio = Math.max(0, Math.min(foco - 3, linhas.length - altura));
  const largo = cols >= 100;
  return (
    <Box flexDirection="column">
      {linhas.slice(inicio, inicio + altura).map((l) => {
        const ativo = l.situacao === 'rodando';
        const apagado = l.situacao === 'pendente' || l.situacao === 'pulado';
        const dur = l.inicio ? agora - l.inicio : l.duracaoMs;
        return (
          <Box key={l.chave}>
            <Box width={3}>
              <Text color={l.guiaAtiva ? 'cyan' : 'gray'}>{l.guia === 'inicio' ? '╭' : l.guia === 'fim' ? '╰' : l.guia ? '│' : ' '}</Text>
            </Box>
            <Box width={largo ? 44 : 34} flexShrink={0}>
              <Text wrap="truncate-end">
                {l.tipo === 'suite' && <Text color="gray">{`    ${l.galho} `}</Text>}
                <Marcador s={l.situacao} />
                {l.numero != null && <Text color="gray">  {String(l.numero).padStart(2)}</Text>}
                {'  '}
                <Text bold={l.tipo === 'estagio' || ativo} dimColor={apagado} color={ativo ? 'cyan' : l.situacao === 'falhou' ? 'red' : undefined}>
                  {l.nome}
                </Text>
              </Text>
            </Box>
            <Box flexGrow={1}>
              <Text wrap="truncate-end" color={ativo ? 'cyan' : l.situacao === 'falhou' ? 'red' : 'gray'}>
                {l.situacao === 'pulado' ? 'pulado' : l.situacao === 'pendente' && l.tipo === 'suite' ? 'na fila' : (l.detalhe ?? '')}
              </Text>
            </Box>
            <Box width={9} justifyContent="flex-end">
              <Text color={ativo ? 'cyan' : undefined}>{dur !== undefined ? duracaoCurta(dur) : ''}</Text>
            </Box>
          </Box>
        );
      })}
    </Box>
  );
}

/** Escolha dos tipos de teste antes de rodar. */
function Escolha({ marcados, foco }: { marcados: Set<TipoDeTeste>; foco: number }) {
  const { projeto } = useNavegacao();
  const config = lerConfig(projeto);
  const ultima = listarExecucoes(projeto)[0];
  return (
    <Box flexDirection="column">
      <Text bold>Rodar a esteira de testes</Text>
      <Text> </Text>
      {TIPOS_DE_TESTE.map((tipo, i) => {
        const estagios = estagiosDaEsteira(config, [tipo]);
        const suites = estagios.flatMap((e) => e.suites);
        const vazio = !estagios.length;
        return (
          <Box key={tipo}>
            <Text color={i === foco ? 'cyan' : 'gray'}>{i === foco ? '› ' : '  '}</Text>
            <Text color={vazio ? 'gray' : marcados.has(tipo) ? 'green' : undefined}>{vazio ? '[–]' : marcados.has(tipo) ? '[x]' : '[ ]'} </Text>
            <Box width={14}>
              <Text bold={!vazio} dimColor={vazio}>
                {i + 1} {NOME_DO_TIPO[tipo]}
              </Text>
            </Box>
            <Text color="gray" wrap="truncate-end">
              {vazio ? 'nenhum estágio deste tipo em .aikit/config.json' : suites.map((s) => s.nome).join(' · ')}
              {estagios.some((e) => e.antes) ? '  (prepara o ambiente)' : ''}
            </Text>
          </Box>
        );
      })}
      <Text> </Text>
      <Text>
        <Text color="gray">última    </Text>
        {ultima ? (
          <>
            <Text color={COR_DESFECHO[ultima.desfecho]}>{ROTULO_DESFECHO[ultima.desfecho]}</Text>
            <Text color="gray">
              {' '}
              · {ultima.tipos.length ? ultima.tipos.map((t) => NOME_DO_TIPO[t]).join(' + ') : 'completa'} · {ha(ultima.inicio)} · {ultima.origem}
            </Text>
          </>
        ) : (
          <Text color="gray">nenhuma execução registrada</Text>
        )}
      </Text>
    </Box>
  );
}

function VisorDeLog({ linhas, abas, aba, falhou, altura }: { linhas: string[]; abas: string[]; aba: number; falhou: boolean; altura: number }) {
  return (
    <Box flexDirection="column">
      <Box justifyContent="space-between">
        <Text wrap="truncate-end">
          <Text bold>log </Text>
          {abas.map((a, i) => (
            <Text key={a} inverse={i === aba} color={i === aba && falhou ? 'red' : undefined} dimColor={i !== aba}>
              {' '}
              {a}{' '}
            </Text>
          ))}
        </Text>
        <Text color="gray">[tab] trocar · [l] tela cheia</Text>
      </Box>
      {linhas.slice(-altura).map((t, i) => (
        <Text key={i} wrap="truncate-end" color="gray">
          {t || ' '}
        </Text>
      ))}
      {Array.from({ length: Math.max(0, altura - linhas.length) }, (_, i) => (
        <Text key={`v${i}`}> </Text>
      ))}
    </Box>
  );
}

export function TelaTestes({ tipos, registro: inicial }: { tipos?: TipoDeTeste[]; registro?: RegistroDeTeste }) {
  const nav = useNavegacao();
  const { projeto } = nav;
  const { cols, rows } = useDimensoes();
  const config = lerConfig(projeto);
  const disponiveis = TIPOS_DE_TESTE.filter((t) => estagiosDaEsteira(config, [t]).length);
  const [marcados, setMarcados] = useState<Set<TipoDeTeste>>(new Set(tipos?.length ? tipos : disponiveis));
  const [foco, setFoco] = useState(0);
  const [erro, setErro] = useState<string>();
  const [registro, setRegistro] = useState<RegistroDeTeste | undefined>(inicial);
  const [, setVersao] = useState(0);
  const [aba, setAba] = useState(0);
  const [logCheio, setLogCheio] = useState(false);
  const [rolagem, setRolagem] = useState<number | 'fim'>('fim');
  const controlador = useRef<AbortController | null>(null);

  useEffect(() => () => controlador.current?.abort(), []);

  const iniciar = () => {
    const escolhidos = TIPOS_DE_TESTE.filter((t) => marcados.has(t));
    if (!escolhidos.length) return setErro('marque pelo menos um tipo de teste');
    // todos os disponíveis marcados = a esteira completa
    const pedidos = escolhidos.length === disponiveis.length ? [] : escolhidos;
    let r: RegistroDeTeste;
    try {
      r = novoRegistro(projeto, config, { tipos: pedidos });
    } catch (e) {
      return setErro(mensagemDeErro(e));
    }
    controlador.current = new AbortController();
    setErro(undefined);
    setRegistro(r);
    let pendente = false;
    executarEsteira(
      projeto,
      config,
      {
        tipos: pedidos,
        sinal: controlador.current.signal,
        aoMudar: () => {
          if (pendente) return;
          pendente = true;
          setTimeout(() => {
            pendente = false;
            setVersao((v) => v + 1);
          }, 120);
        },
      },
      r,
    ).then(() => setVersao((v) => v + 1));
  };

  const todasAsSuites = registro ? registro.estagios.flatMap((e) => passosDoEstagio(e).map((s) => ({ e, s }))) : [];
  const ativas = todasAsSuites.filter(({ s }) => s.situacao === 'rodando');
  const falhas = registro?.desfecho === 'falha' ? todasAsSuites.filter(({ s }) => s.situacao === 'falhou') : [];
  const exibidas = ativas.length ? ativas : falhas.length ? falhas : todasAsSuites.filter(({ s }) => s.saida.length).slice(-1);
  const abaAtual = Math.min(aba, Math.max(0, exibidas.length - 1));
  const executando = registro?.desfecho === 'executando';

  useInput((input, key) => {
    if (!registro) {
      if (key.escape) return nav.voltar();
      if (key.upArrow) return setFoco((f) => (f + TIPOS_DE_TESTE.length - 1) % TIPOS_DE_TESTE.length);
      if (key.downArrow) return setFoco((f) => (f + 1) % TIPOS_DE_TESTE.length);
      const alternar = (tipo: TipoDeTeste) => {
        if (!disponiveis.includes(tipo)) return;
        const novo = new Set(marcados);
        if (novo.has(tipo)) novo.delete(tipo);
        else novo.add(tipo);
        setMarcados(novo);
      };
      if (input === ' ') return alternar(TIPOS_DE_TESTE[foco]);
      if (['1', '2', '3'].includes(input)) return alternar(TIPOS_DE_TESTE[Number(input) - 1]);
      if (input === 'a') return setMarcados(new Set(disponiveis));
      if (key.return) return iniciar();
      return;
    }
    if (input === 'l') return setLogCheio(!logCheio);
    if (key.tab) return setAba((abaAtual + 1) % Math.max(1, exibidas.length));
    if (logCheio) {
      if (key.upArrow) return setRolagem((r) => (r === 'fim' ? 0 : r) + 1);
      if (key.downArrow) return setRolagem((r) => (r === 'fim' || r <= 1 ? 'fim' : r - 1));
      if (key.escape) return setLogCheio(false);
    }
    if (executando) {
      if (input === 'c') controlador.current?.abort();
      return;
    }
    if (key.escape || key.return) return nav.voltar();
    if (input === 'r') {
      setRegistro(undefined);
      setAba(0);
    }
  });

  if (!registro)
    return (
      <Tela cols={cols} rows={rows}>
        <Topo cols={cols} titulo="testes" sub="esteira" />
        <Bloco crescer>
          <Box paddingY={1} flexDirection="column">
            {disponiveis.length ? (
              <Escolha marcados={marcados} foco={foco} />
            ) : (
              <Text color="yellow">a esteira não tem estágios. Configure em .aikit/config.json (o menu "criar config" gera um exemplo).</Text>
            )}
            {erro && <Text color="red">✖ {erro}</Text>}
          </Box>
        </Bloco>
        <Divisor cols={cols} />
        <Bloco>
          <Atalhos itens={[['espaço', 'marcar'], ['1-3', 'tipo'], ['a', 'todos'], ['enter', 'rodar'], ['esc', 'voltar']]} />
        </Bloco>
        <Base cols={cols} />
      </Tela>
    );

  if (logCheio) {
    const todas = (lerTexto(path.join(projeto.raiz, registro.log)) ?? '').split('\n');
    const altura = rows - 3;
    const deslocamento = rolagem === 'fim' ? 0 : rolagem;
    const fim = Math.max(altura, todas.length - deslocamento);
    return (
      <Tela cols={cols} rows={rows}>
        <Topo cols={cols} titulo="log dos testes" sub={til(path.join(projeto.raiz, registro.log))} />
        <Bloco crescer>
          {todas.slice(Math.max(0, fim - altura), fim).map((l, i) => (
            <Text key={i} wrap="truncate-end" color={/\b(falhou|erro|error|fail)/i.test(l) ? 'red' : /\b(warn|aviso)/i.test(l) ? 'yellow' : undefined}>
              {l || ' '}
            </Text>
          ))}
        </Bloco>
        <Base cols={cols} />
        <Atalhos itens={[['l', 'voltar'], ['↑↓', 'rolar'], ['esc', 'voltar']]} />
      </Tela>
    );
  }

  const alturaVisor = rows >= 44 ? Math.floor(rows / 4) : 6;
  const mostraAvisos = !executando && (registro.avisos.length > 0 || registro.desfecho === 'falha');
  const linhasDosAvisos = mostraAvisos ? Math.min(6, registro.avisos.length) + (registro.avisos.length > 6 ? 1 : 0) + 2 : 0;
  const alturaLista = Math.max(3, rows - 6 - 1 - linhasDosAvisos - 1 - (1 + alturaVisor) - 3);
  return (
    <Tela cols={cols} rows={rows}>
      <Box flexShrink={0}>
        <Progresso r={registro} cols={cols} />
      </Box>
      <Topo cols={cols} titulo="estágios" sub={registro.estagios.some((e) => e.paralelo) ? '╭╰ em paralelo' : undefined} />
      <Bloco crescer>
        <ListaDeEstagios r={registro} cols={cols} altura={alturaLista} />
      </Bloco>
      {mostraAvisos && (
        <>
          <Divisor cols={cols} />
          <Bloco>
            {registro.avisos.slice(0, 6).map((a) => (
              <Text key={a} color="yellow" wrap="truncate-end">
                ! {a}
              </Text>
            ))}
            {registro.avisos.length > 6 && <Text color="gray">… e mais {registro.avisos.length - 6} no log</Text>}
            <Text color="gray" wrap="truncate-end">
              log completo: {til(path.join(projeto.raiz, registro.log))}
            </Text>
          </Bloco>
        </>
      )}
      <Divisor cols={cols} />
      <Bloco>
        <VisorDeLog
          linhas={exibidas[abaAtual]?.s.saida ?? []}
          abas={exibidas.map(({ e, s }) => nomeCompleto(e, s))}
          aba={abaAtual}
          falhou={registro.desfecho === 'falha'}
          altura={alturaVisor}
        />
      </Bloco>
      <Divisor cols={cols} />
      <Bloco>
        <Atalhos
          estilo="ponto"
          itens={
            executando
              ? [['l', 'log em tela cheia'], ['tab', 'trocar log'], ['c', 'cancelar']]
              : [['enter', 'voltar ao menu'], ['l', 'log completo'], ['r', 'rodar de novo'], ['esc', 'voltar']]
          }
        />
      </Bloco>
      <Base cols={cols} />
    </Tela>
  );
}
