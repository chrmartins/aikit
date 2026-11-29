# aikit · CLI

O aikit no terminal, em tela cheia, feito com [Ink](https://github.com/vadimdemedes/ink) (React para
terminal). Ele acompanha e controla os **loops** (um agente de IA implementa um projeto etapa por etapa,
sozinho, com verificações, recuperação de falhas e commits automáticos) e roda a **esteira de testes**
(unitários → funcionais → integrados).

O motor fica em [`../core`](../core) e é o mesmo do desktop ([`../desktop`](../desktop)). As duas
interfaces leem e gravam o mesmo `.aikit/` (contrato em [`../FORMATO.md`](../FORMATO.md)).

## Uso

Da pasta do aikit (a primeira vez instala as dependências):

```bash
npm run cli                                  # o projeto é a pasta de onde o npm foi chamado
npm run cli -- --raiz /caminho/do/projeto    # outro projeto
```

Ou direto pelo Node 22.18+, que roda o `.ts` sem compilar:

```bash
node /caminho/do/aikit/cli/bin/aikit.ts
```

A tela se adapta ao tamanho do terminal (mínimo útil: 80×24) e ocupa a janela inteira, como um app em
tela cheia; ao sair, o terminal volta como estava.

### Sem tela (scripts e CI)

```bash
aikit status
aikit agente                                 # agentes instalados e o preferido
aikit agente --usar=codex --modelo=…         # escolhe o agente e o modelo desta máquina
aikit loops:agente --loop=app --agente=copilot   # troca o agente de um loop parado
aikit init                                   # cria .aikit/config.json com a esteira detectada no projeto
aikit loops
aikit loops:new --nome=app --objetivo="…"    # planeja (rascunho)
aikit loops:new --nome=app --specs=./specs   # specs prontas
aikit loops:approve --loop=app
aikit loops:start --loop=app                 # vigia em segundo plano
aikit loops:status --loop=app
aikit loops:log --loop=app --seguir
aikit loops:pause --loop=app
aikit loops:stop --loop=app
aikit testes                                 # esteira completa
aikit testes --tipos=unitario,funcional      # só alguns tipos
aikit testes:historico
aikit memoria                                # skills do projeto e aprendizados dos loops
aikit avaliar --cenario=fumaca               # mede o próprio aikit (agente real: --confirmar)
aikit avaliar:comparar                       # compara as duas últimas avaliações
aikit loops:orcamento --loop=app --custo=30 --horas=4   # limites do loop (0 remove)
aikit loops:aprovar-fase --loop=app --continuar          # aprova a fase entregue e segue
aikit loops:plano --loop=app                             # o plano com os números (🔒 = travada)
aikit loops:etapa:incluir --loop=app --fase=2 --titulo="Login"   # e etapa:editar/remover/mover, fase:incluir/renomear/remover
aikit loops:ajustes --loop=app --texto="…"               # pede ajustes: vira uma etapa no fim da fase
aikit memoria:gerar                          # o agente escreve as skills de convenções
aikit memoria:consolidar                     # aprendizados dos loops → skills
```

`aikit` aqui é `node <aikit>/cli/bin/aikit.ts` (ou `npm link` dentro de `cli/`).

## Como o loop funciona (engenharia de loop + grafo)

```
LOOP ── FASE 1 ── etapa 1 ─┐
     │        └── etapa 2 ─┤   cada etapa = uma iteração, sempre com os mesmos 7 passos:
     ├── FASE 2 ── etapa 3 ─┤
     │        └── …        ─┘   Propor a spec → Verificar ponto de partida → Commit da proposta
     └── …                      → Aplicar a spec → Verificar a mudança → Arquivar a spec → Commit da entrega
```

1. **Plano.** De um **objetivo** (o Claude lê o repositório, só leitura, e devolve fases, etapas, escopo,
   prefixo de commit e comandos de verificação; o loop nasce como **rascunho** e você aprova) ou de
   **specs prontas** (uma pasta de `.md`: cada arquivo é uma etapa; subpastas viram fases; checklists
   `- [ ]` viram as tarefas).
2. **Iteração.** Para cada etapa, os 7 passos rodam em ordem. Cada sessão do Claude é **nova** (sem
   memória acumulada): o que passa de uma para outra fica em arquivo (a spec `proposta.md` +
   `tarefas.md`, o código, o `loop.json`).
3. **Aplicar** roda em lotes de tarefas (uma sessão por lote) até todas estarem marcadas `[x]`.
   Enquanto isso, uma sessão **em paralelo** já escreve a spec da próxima etapa (proposta antecipada).
4. **Verificações** (build, lint, tipos ou a **esteira de testes**) rodam antes e depois. Falhou: repete uma vez (falha
   intermitente) e, se continuar, o Claude corrige (até `correcoes`).
5. **Recuperação.** Se um passo falha, abre uma sessão do Claude focada no erro. Quem decide se resolveu
   é a **pós-condição do passo**, conferida pelo aikit (tarefas marcadas, verificações passando, spec
   arquivada…). Resolvido: o passo fica `aviso · recuperado`. Precisa de uma pessoa (login,
   credencial, decisão): o loop fica **aguardando você**, com o que fazer.
6. **Commits restritos** ao escopo do loop + pasta do loop, com o trailer `Loop: <nome>`.
7. **Segundo plano.** Iniciar sobe um **vigia** destacado do terminal: fechar a interface não para o
   loop. A interface só lê `agora.json`, `eventos.jsonl` e `loop.json` (a cada 1 s).

Os limites ficam em `config.limites` no `loop.json` (`tentativasPorPasso`, `recuperacoesPorIteracao`,
`correcoes`, `continuacoes`, `tarefasPorSessao`, `sessaoMin`, `sessaoOciosaMin`, `comandoMin`,
`iteracoesPorExecucao`); o modelo em `config.modelo`. Os prompts ficam em `../core/src/loops/prompts/*.md`.

## As telas

| Tela | O que tem | Teclas |
| --- | --- | --- |
| **Menu** | logo em degradê, pasta e branch, grupos (Desenvolvimento, Testes, os do `config.json`, Configuração), busca ao digitar (nome, descrição e palavras-chave, sem acento: "testes unitarios"), itens indisponíveis apagados com o motivo, resumo vivo dos loops (`▶ 1 executando · ⚑ 1 aguardando`), submenus com trilha | `↑↓` `enter` · `esc` limpa a busca, volta do submenu e, no menu principal, fecha a ferramenta (ou o item "sair") |
| **Loops** | todos os loops, executando/aguardando primeiro, com mini-barras por fase, tempo, custo | `enter` `n` |
| **Painel do loop** | status, tempo, custo, fase e barra geral; à esquerda o plano (fases e etapas com marcador); no centro a etapa com os 7 passos (duração, custo, `2× · recuperado`, barra de tarefas do Aplicar), a atividade do agente e o que roda em paralelo; faixa "precisa de você". Em 80 colunas a lateral vira uma linha `✔ Fundamentos 3/3 · ▶ Dados 2/4` | `i` iniciar/continuar · `p` pausar · `x` parar · `l` logs · `d` detalhes · `↑↓` etapas · `enter` abrir etapa · `a`/`D` aprovar/descartar rascunho |
| **Detalhe / logs** | tentativas, sessões do agente (duração, custo, turnos), recuperações (erro, causa, ação, resolvida), log rolável com nível colorido | `1-8` níveis · `/` busca · `n` próxima · `t` passo · `f` seguir |
| **Novo loop** | nome, origem (objetivo ou specs), objetivo em várias linhas, planejamento ao vivo | `ctrl+d` planeja |
| **Testes** | escolha dos tipos (unitários, funcionais, integrados), painel "num relance" (barra, `N de M passos`, cronômetro, `agora: …`, estágios), estágios com suítes, preparo/encerramento do ambiente e guia `╭│╰` das paralelas, visor do log com abas, desfecho verde/amarelo/vermelho com avisos e o caminho do log | `espaço`/`1-3` marcar · `a` todos · `enter` rodar · `l` log em tela cheia · `tab` trocar log · `c` cancelar · `r` de novo |
| **Histórico de testes**, **Status**, **comandos do projeto** (itens do `config.json`) | | `enter` abre uma execução |

Para ver as telas renderizadas sem abrir o terminal, `FORCE_COLOR=3 npx tsx scripts/capturar.tsx` monta
um projeto de demonstração, roda um loop e a esteira de testes de verdade com o Claude falso e grava cada tela em
`capturas/index.html` (fora do git).

Nenhuma tecla de letra fecha a ferramenta (digitar uma busca com "q" não sai): `esc` volta uma tela e, no
menu principal, sai. Também dá para sair pelo item "sair" do menu.

Cores com significado em todas as telas: verde ok/entregue, ciano executando, amarelo aviso/pausado,
vermelho falha, magenta aguardando uma pessoa, cinza pendente/pulado.

## `.aikit/config.json`

Opcional. Liga a esteira de testes e itens extras do menu (`aikit init` detecta os testes do projeto ou cria um exemplo). O formato está
em [`../FORMATO.md`](../FORMATO.md#configjson).

## Estrutura

```
bin/aikit.ts             entrada: o Node roda o .ts e registra o tsx para o resto (JSX e core)
src/main.tsx             comandos sem tela (do core) ou a interface
src/ui/
  App.tsx                navegação por pilha de telas
  menu/ loops/ testes/   as telas
  TelaComando TelaStatus moldura comum hooks tema
scripts/capturar.tsx     grava as telas em HTML (demonstração com o Claude falso)
test/                    telas em vários tamanhos, busca, formatos e argumentos
```

## Testes

```bash
npm test             # node --test: telas em 80×24, 120×40 e 200×60, busca, formatos, argumentos
npm run check-types  # tsc sem emitir (inclui o core)
```

O motor tem os próprios testes em `../core` (ponta a ponta com o Claude falso e a esteira).

Variáveis: `AIKIT_RAIZ` (raiz do projeto), `AIKIT_CLAUDE` (executável do Claude; `.ts`/`.js`/`.mjs` roda
com `node`), `AIKIT_FALSO_ATRASO` (ms entre os eventos do Claude falso).

Para experimentar sem gastar tokens:

```bash
AIKIT_CLAUDE=$PWD/../core/scripts/agente-falso.ts npm start
```

## Documentação (`docs/`)

`docs/telas/` tem as referências visuais das telas e `docs/prompts/` os prompts usados para construí-las.
