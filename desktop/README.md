# aikit · desktop

O aikit como aplicação desktop, em **Electron + React** (TypeScript). Mostra os mesmos loops e a mesma
esteira de testes do CLI, lendo o mesmo `.aikit/` do projeto com o mesmo motor (`../core`).

```bash
npm run desktop                                    # abre na tela Projetos (escolha a pasta)
npm run desktop -- --raiz /caminho/da/aplicacao    # já abre neste projeto
```

Sem `--raiz`, o desktop reabre o último projeto usado; na primeira vez, abre na tela **Projetos**.

## Telas

| Tela | O que tem |
| --- | --- |
| **Projetos** | **Abrir pasta…** (o explorador de arquivos do sistema) e os **recentes** (`~/.aikit/projetos-recentes.json`), com loops, branch e o que pede atenção em cada um; trocar de projeto sem fechar o app |
| **Loops** | **Primeiros passos** num projeto recém-aberto (git, **Detectar os testes**, gerar as skills, primeiro loop);  cartões ordenados pelo que pede atenção (aguardando, executando, falhou… concluídos por último), mini-progresso por fase, tempo e custo; faixa magenta para cada loop que aguarda você |
| **Painel do loop** | cabeçalho com status, agente, branch, **orçamento** (o quanto foi usado de cada limite, com barra; editar com o loop parado), `N de M etapas`, barra por fase, tempo, custo, iteração, o passo de agora e o que vem depois; botões **Iniciar/Continuar**, **Pausar**, **Parar**, **Aprovar** e **Descartar**; faixa de alerta (aguardando, falhou, pausado, rascunho); **revisão da fase** (com aprovação por fase: as etapas entregues, commits e avisos, e os botões Aprovar e continuar, Só aprovar e Pedir ajustes); o **grafo de fases** (colunas com as etapas como nós ligados, a atual pulsando), com o modo **editar plano** (incluir, editar, mover e remover etapas pendentes; incluir, renomear e remover fases; histórico das mudanças); a **etapa atual** com os 8 passos (inclusive o **Revisar**) (tempo, custo, tentativas, selo de recuperação, barra de tarefas do Aplicar, proposta em paralelo); a **atividade do agente** ao vivo; as **métricas** |
| **Etapa e logs** | seletor de etapa; linha do tempo dos passos com as recuperações aninhadas (erro → causa → correção → resolvida ou não); sessões do agente (turnos, duração, custo); commit, duração e custo das etapas entregues; **console** com filtro por nível, busca, "só esta etapa" e rolagem automática que pausa ao rolar para cima |
| **Novo loop** | a partir de um objetivo (o agente planeja, com a saída ao vivo) ou de uma pasta de specs prontas; escolha do agente e do modelo (começa com a preferência da máquina), **orçamento** (só os limites que o agente informa) e garantias |
| **Memória do projeto** | as skills do projeto (com o conteúdo de cada uma e os problemas de formato) e os aprendizados de cada loop; botões **Gerar skills do código** e **Consolidar aprendizados**, com a saída ao vivo |
| **Esteira de testes** | escolha dos tipos, **Rodar** e **Cancelar**; os estágios como colunas com as suítes (preparo e encerramento do ambiente tracejados); saída da suíte escolhida ou o log completo; histórico das execuções, manuais e dos loops |
| **Avaliação do aikit** | os cenários de referência, repetições e **Avaliar** (pede confirmação quando o agente gasta tokens); os relatórios com a taxa de sucesso, custo, tempo, sessões, recuperações e correções por cenário, comparados com a avaliação anterior |
| **Status** | **agente de IA desta máquina** (Claude Code, Codex ou Copilot, e o modelo); agentes instalados, git, Node, repositório, config e esteira; cria o config com a esteira detectada |

Tema escuro por padrão e variante clara (botão no topo). Cores com o mesmo significado do CLI: verde
entregue/ok, ciano rodando, âmbar aviso/pausado, vermelho falha, magenta aguardando você, cinza pendente.

## Como funciona

```
renderer/ (React, sem acesso ao Node) ──window.aikit──▶ src/preload.ts ──IPC──▶ src/main.ts ──▶ core/
```

- `src/api.ts`: o contrato entre as telas e o processo principal.
- `src/main.ts`: lê o `.aikit/` pelo core. Iniciar um loop sobe o **vigia** do CLI (um processo à
  parte: fechar a janela não para o loop). O planejamento roda no CLI sem tela, com a saída enviada linha
  a linha para a janela. A esteira roda no próprio processo principal e grava em `.aikit/testes/`.
- O Node dos processos filhos é o do PATH (ou `AIKIT_NODE`), não o do Electron.

## Build

```bash
npm run build -w desktop    # dist/main.js (esbuild) · dist/preload.cjs · dist/renderer/ (Vite)
npm run check-types -w desktop
```

Para capturar uma tela em PNG (documentação, revisão visual) sem interagir:

```bash
AIKIT_CAPTURA=/tmp/tela.png AIKIT_TELA=loop=meu-loop ./node_modules/.bin/electron desktop --raiz /caminho/do/projeto
```

`AIKIT_TELA` aceita `loops`, `loop=<nome>`, `etapa=<nome>:<número>`, `testes`, `novo` e `status`.

`docs/telas/` tem as referências visuais que guiaram as telas.
