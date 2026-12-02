# aikit · formato compartilhado e motor do grafo

O aikit tem um motor só, em `core/` (TypeScript), e duas interfaces que o usam:
`cli/` (Ink + React, no terminal) e `desktop/` (Electron + React). As duas leem e
gravam **o mesmo formato em disco**: um loop criado no CLI aparece no desktop, um
loop iniciado no desktop pode ser pausado no CLI, e o histórico da esteira de
testes é o mesmo. Este documento é o contrato do formato e a semântica do motor.

Tudo fica em `<raiz>/.aikit/`, onde `<raiz>` é a raiz do repositório git
(`git rev-parse --show-toplevel`); sem git, a pasta mais próxima (a atual ou uma acima) que já tem
`.aikit/`; e, sem nenhuma, a pasta atual. Assim, abrir a ferramenta de dentro de uma
subpasta usa a raiz do projeto.

```
.aikit/
  .gitignore            loops/*/.execucao/ e testes/ (criado pelo aikit)
  config.json           opcional: esteira de testes e itens extras do menu
  loops/<nome>/
    loop.json           fonte da verdade: configuração, grafo, iteração, totais
    plano.md            exportado do loop.json a cada gravação (só leitura humana)
    specs/NN-assunto/   proposta.md + tarefas.md da etapa
    specs/arquivo/NN-assunto/   specs das etapas entregues
    .execucao/          fora do git
      vigia.pid         pid do processo que executa o loop
      agora.json        retrato ao vivo (atualizado a cada evento, no máx. 4x/s)
      eventos.jsonl     log completo, uma linha JSON por evento
      controle.json     pedidos da interface para o vigia
      sessoes/          stream-json bruto de cada sessão do Claude
      verificacoes/     saída de cada comando de verificação
  testes/
    AAAAMMDD-HHMMSS-<tipos>.json      registro de uma execução da esteira
    AAAAMMDD-HHMMSS-<tipos>.log       log completo
```

Todo JSON é gravado de forma **atômica** (grava em `arquivo.tmp-<pid>` e renomeia),
UTF-8, indentado com 2 espaços. Datas: `em`/`desde`/`atualizadoEm` em
milissegundos Unix; campos terminados em `Em`/`inicio`/`fim` dentro do `loop.json`
em ISO-8601. Durações em milissegundos, custo em dólares (número).

## O grafo

Um **loop** tem um plano em **fases** (ex.: Fundamentos, Dados, Telas, Entrega).
Cada fase tem **etapas** numeradas continuamente (1..N no loop inteiro). Cada
etapa vira uma **spec** e é entregue por uma **iteração**, que percorre sempre os
mesmos **passos**, nesta ordem (as arestas do grafo):

| id               | nome                       | o que faz | pós-condição (quem decide se deu certo) |
| ---------------- | -------------------------- | --------- | --------------------------------------- |
| `propor`         | Propor a spec              | sessão do agente cria `specs/NN-assunto/proposta.md` e `tarefas.md` (prompt `propor`). Spec pronta: só cria o `tarefas.md` se faltar (prompt `tarefas`); se já houver tarefas, termina `ok` sem Claude, detalhe `spec pronta`. Proposta antecipada já escrita: revisa (mesmo prompt `propor`) | `proposta.md` existe e `tarefas.md` tem ≥ 1 tarefa; com `qualidade`, a spec tem `## Critérios de aceite` |
| `partida`        | Verificar ponto de partida | roda as verificações; falhou → repete uma vez; falhou de novo → sessão `corrigir` (até `limites.correcoes`). Sem verificações → `pulado` | todas as verificações passam |
| `commitProposta` | Commit da proposta         | `git add -A -- <pasta do loop>` + `git commit -m "docs(<loop>): proposta da etapa N · <título>" -- <pasta do loop>`. Sem git ou nada a commitar → `pulado` | — |
| `aplicar`        | Aplicar a spec             | sessões do Claude em lotes de até `limites.tarefasPorSessao` tarefas abertas (prompt `aplicar`). Uma sessão que não marca nenhuma tarefa conta como continuação; mais de `limites.continuacoes` seguidas → falha. Durante o passo, `agora.json.tarefas` mostra o progresso. Começa a proposta antecipada da próxima etapa | todas as tarefas do `tarefas.md` marcadas `[x]`; com `qualidade` e git, também a conferência da entrega (abaixo) |
| `verificar`      | Verificar a mudança        | igual a `partida`, depois da implementação | todas as verificações passam |
| `revisar`        | Revisar a entrega          | com `qualidade.revisar`: sessão nova (prompt `revisar`, só leitura) compara o diff desde `commitInicial` com a spec e responde `{ aprovado, resumo, problemas, tarefasNovas, evidencias }`. Cada critério de aceite precisa de uma evidência (`{ criterio, arquivo, teste }`) que o aikit confere no disco: o arquivo é de teste, existe e cita o nome do teste. Critério sem prova vira a tarefa "Teste do CA-N", mesmo com `aprovado: true`; o registro fica em `evidencias.md`, na pasta da spec. Tarefas novas viram o grupo `## Revisão N` do `tarefas.md`; o aikit roda o Aplicar e o Verificar de novo, até `limites.revisoes` rodadas. Sem `qualidade.revisar` → `pulado` | todas as tarefas marcadas e as verificações passam |
| `arquivar`       | Arquivar a spec            | move `specs/NN-assunto` para `specs/arquivo/NN-assunto` (sem Claude) | a pasta existe em `specs/arquivo/` |
| `commitEntrega`  | Commit da entrega          | `git add -A -- <escopo...> <pasta do loop>` + `git commit -m "<prefixoCommit>: <título>" -- <mesmos caminhos>`; marca a etapa como `entregue` com o hash, duração, custo e o resumo dos passos | — |

Escopo vazio = o repositório inteiro (`.`). Os commits levam o trailer
`Loop: <nome>` no fim da mensagem.

Uma iteração guarda os próprios passos (`iteracao.passos`): as iterações criadas antes do passo `revisar`
continuam com 7 passos e terminam assim.

### Garantias de qualidade

Os loops novos nascem com `config.qualidade = { criterios: true, revisar: true, exigirTestes: false }`. Sem o campo
(loops antigos), nada disso vale.

- **Critérios de aceite:** a spec tem `## Critérios de aceite` com linhas `- **CA-N** Dado …, quando …, então …`, e
  cada critério tem ao menos uma tarefa de teste que o cita. Numa spec pronta, os critérios ficam no `tarefas.md`.
- **Conferência da entrega** (fim do Aplicar, com git), contra `iteracao.commitInicial` e sem a pasta do loop:
  algum arquivo do escopo mudou; nenhum arquivo de teste sumiu (`iteracao.arquivosDeTeste` guarda a contagem do
  início); nenhuma linha adicionada em arquivo de teste desativa ou isola testes (`.skip`, `.only`, `xit`, `fit`,
  `@Disabled`, `@Ignore`, `pytest.mark.skip`…). Sem teste novo ou alterado: falha com `exigirTestes`, senão o passo
  fica `aviso`.
- **Revisão:** o passo `revisar`, acima, com a evidência por critério (o teste que prova cada `CA-N`, conferido no disco;
  que ele passa, garante o Verificar).

Mudar as garantias de um loop parado: `aikit loops:garantias --loop=x --revisar=nao --exigir-testes=sim`
(`loops:new` aceita `--sem-revisao`, `--exigir-testes` e `--sem-branch`).

### Avaliação do aikit

Cenários de referência medem o próprio aikit (`core/src/avaliacao/`). Um cenário é uma pasta com `cenario.json`,
`projeto/` (os arquivos de partida), `specs/` (as specs prontas; ou `origem: "objetivo"` com `objetivo`) e `aceite/`
(testes de aceite **escondidos**: só são copiados para `.aikit-aceite/` depois que o loop termina).

```jsonc
{
  "titulo": "Função com testes", "descricao": "…", "origem": "specs",
  "verificacoes": [{ "rotulo": "Testes", "comando": "npm test", "pasta": "." }],
  "aceite": [{ "rotulo": "testes de aceite", "comando": "node --test '.aikit-aceite/*.test.ts'" }],
  "orcamento": { "custo": 5, "horas": 1 }, "garantias": { "revisar": false }
}
```

O aikit traz três (`avaliacao/cenarios/`: `fumaca`, `funcao-com-testes`, `corrigir-bug`); um projeto pode ter os seus
em `.aikit/cenarios/`. Cada execução: pasta temporária, git, loop com o agente e o modelo escolhidos, vigia, aceite.
**Sucesso** = loop `concluido` e todos os testes de aceite passando.

- `aikit avaliar [--cenario=a,b] [--agente=…] [--modelo=…] [--repeticoes=N] [--manter]`: com um agente de verdade,
  exige `--confirmar` (gasta tokens). Sai com 1 se algum cenário não teve sucesso.
- Relatório em `.aikit/avaliacoes/<carimbo>-<agente>[-<modelo>].json` e `.md`: versão do aikit, impressão digital dos
  prompts (hash de `core/src/loops/prompts/`), cada execução (status, aceite, custo, tokens, premium, sessões, turnos,
  recuperações, correções, avisos) e o resumo por cenário (taxa de sucesso e médias). O `.md` compara com a avaliação
  anterior do mesmo agente e modelo.
- `aikit avaliar:cenarios`, `aikit avaliar:relatorios`, `aikit avaliar:comparar [--antes=id] [--depois=id]`.
- No desktop: página **Avaliação do aikit** (cenários, repetições, Avaliar com confirmação de gasto, relatórios com a
  comparação).

### Edição do plano

Com o loop parado (inclusive em rascunho), o plano pode mudar (`core/src/loops/edicao.ts`):

| operação | CLI | o que faz |
| --- | --- | --- |
| `adicionarEtapa` | `loops:etapa:incluir --fase=N --titulo=… [--descricao=…] [--posicao=P]` | etapa nova numa fase (no fim, ou na posição P) |
| `editarEtapa` | `loops:etapa:editar --etapa=N [--titulo=…] [--descricao=…]` | muda título e descrição |
| `removerEtapa` | `loops:etapa:remover --etapa=N` | tira a etapa do plano |
| `moverEtapa` | `loops:etapa:mover --etapa=N --fase=F [--posicao=P]` | muda de lugar, na mesma fase ou em outra |
| `adicionarFase` | `loops:fase:incluir --nome=… [--depois=F]` | fase nova (vazia) |
| `renomearFase` | `loops:fase:renomear --fase=F --nome=…` | muda o nome |
| `removerFase` | `loops:fase:remover --fase=F` | tira a fase e as etapas dela |

Fases, etapas e posições começam em 1 no CLI. `loops:plano` mostra os números e o que está travado.

- **O que já aconteceu não muda:** etapas entregues e a etapa em andamento ficam travadas. Etapas novas ou movidas
  só entram depois da última travada, para a numeração das entregues não mudar; fases novas, depois das fases com
  etapas travadas.
- **Specs já escritas:** a de uma etapa removida (ou de uma fase removida) vai para `specs/removidas/<spec>-<carimbo>`;
  a de uma proposta antecipada cuja descrição mudou também (ela será proposta de novo). Numa spec pronta, editar não
  muda a `proposta.md` escrita pela pessoa.
- Depois de cada mudança, as etapas são renumeradas e as pastas das specs pendentes, renomeadas; o `plano.md` é
  exportado de novo; a mudança fica em `historicoDoPlano: [{ em, quem, descricao }]`.
- Um loop concluído que ganha etapa volta a `pausado`. O plano precisa de pelo menos uma etapa.
- No desktop: link **editar plano** no painel (com o loop parado), com ↑ ↓ ✎ ✕ em cada etapa pendente, **+ etapa**,
  **+ fase**, renomear e remover fase, e o histórico das mudanças.

### Aprovação ao fim de cada fase

Os loops novos nascem com `config.aprovarFases: true` (desligar: `--aprovar-fases=nao` ou a opção no desktop; sem o campo, loops antigos, fica desligada). Com ela, quando a última etapa de uma fase é entregue e ainda há fases com etapas pendentes, o vigia
grava `aprovacaoDeFase = { fase, indice, desde, proxima, commits }` e termina `aguardando` (motivo e `oQueFazer`
dizem qual fase revisar e como decidir). Enquanto houver aprovação pendente, o vigia não roda etapas e `conferir`
recusa continuar. A proposta antecipada não atravessa a fronteira da fase.

- **Aprovar** (`aikit loops:aprovar-fase --loop=x [--continuar] [--comentario="…"]`, tecla `a` no painel do CLI,
  botões **Aprovar e continuar** / **Só aprovar** no desktop): limpa a pendência, registra em `fasesAprovadas` e o
  loop segue para a próxima fase.
- **Pedir ajustes** (`aikit loops:ajustes --loop=x --texto="…"`, botão **Pedir ajustes** no desktop): o texto vira uma
  etapa nova no fim da fase ("Ajustes da fase X", com o pedido na descrição). As etapas pendentes seguintes são
  renumeradas, e as pastas das specs já escritas, renomeadas. Quando a etapa de ajustes é entregue, a fase volta para
  a revisão.
- `fasesAprovadas`: `[{ fase, em, quem, decisao: "aprovada" | "ajustes", comentario }]`.
- A última fase não pede aprovação (não há próxima fase).
- Ligar ou desligar num loop parado: `aikit loops:garantias --loop=x --aprovar-fases=sim` (`loops:new` aceita
  `--aprovar-fases`).

### Orçamento

`config.orcamento = { custo?, horas?, tokens?, premium? }` (US$, horas de trabalho somadas entre as execuções,
tokens de entrada + saída, requisições premium). Sem o campo, sem limite. Cada agente informa uma coisa: o Claude
Code, o custo; o Codex, os tokens; o Copilot, os tokens e as requisições premium; o tempo vale para todos (um limite
que o agente não informa nunca é atingido, e as interfaces avisam).

- O aikit confere antes de cada passo e antes de cada sessão. Atingido um limite, nenhuma sessão nova começa: o passo
  em andamento volta para `pendente`, o loop termina `pausado` com o motivo e `oQueFazer`. A sessão que já estava
  rodando termina, então o gasto passa do limite em no máximo uma sessão.
- O vigia também confere entre as etapas, e `conferir` (iniciar/continuar) recusa enquanto o orçamento estiver
  esgotado.
- Ao passar de 80% de um limite, um evento `aviso` (uma vez por limite e por execução).
- `totais.tokens` e `totais.premium` somam o que os agentes informam.
- Definir ou mudar (loop parado): `aikit loops:orcamento --loop=x --custo=30 --horas=4 --tokens=2000000 --premium=300`
  (0 remove; `loops:new` aceita as mesmas opções), ou no painel do desktop.

### Memória do projeto

Cada sessão começa sem memória. O aikit guarda duas memórias e as põe no prompt de sistema de toda sessão
(`{{MEMORIA}}` no `sistema.md`):

- **Aprendizados do loop** (`loops/<nome>/aprendizados.md`, versionado com a pasta do loop): uma linha por
  aprendizado, `- [etapa N · origem] texto`. Escrevem nele o agente (os prompts `aplicar`, `corrigir` e `recuperar`
  pedem para anotar o que for não óbvio) e o aikit (cada recuperação que resolveu: `causa → o que fez`). No prompt
  vão os mais recentes que cabem em 6.000 caracteres.
- **Skills do projeto** (`.claude/skills/<nome>/SKILL.md`, no formato aberto de skills: frontmatter com `name` em
  kebab-case igual ao da pasta e `description`). O aikit também lê `.github/skills`, `.agents/skills` e
  `.codex/skills`. O Claude Code carrega as skills sozinho; para todos os agentes, o aikit lista as válidas no prompt,
  com o caminho, e pede para ler a skill antes de mexer no assunto dela.

Fora dos loops (as skills ficam sem commit, para uma pessoa revisar):

- `aikit memoria:gerar`: uma sessão (prompt `skills`) estuda o repositório e escreve de 3 a 8 skills de convenções,
  em `.claude/skills/` (em `.github/skills/` quando o agente é o Copilot). Se o projeto não tem nenhum arquivo de
  instruções (`AGENTS.md`, `CLAUDE.md`, `.github/copilot-instructions.md`), a mesma sessão escreve também o `AGENTS.md`.
- Projeto **sem contexto**: sem esses arquivos, sem README com conteúdo e sem skills válidas. O desktop (Memória do
  projeto) e `aikit memoria` avisam e sugerem gerar.
- `aikit memoria:consolidar [--loop=x]`: uma sessão (prompt `consolidar`) transforma os aprendizados dos loops em
  skills novas ou em atualizações das existentes, conferindo cada um no código.
- Resposta estruturada das duas: `{ criadas, atualizadas, resumo }`; o que vale é o que existe no disco. As sessões
  ficam em `.aikit/memoria/sessoes/` (fora do git).

### Segurança

- **Branch do loop:** os loops novos têm `config.branch = "aikit/<nome>"`. Antes de cada etapa, o vigia deixa o
  repositório nessa branch (cria a partir da atual ou troca para ela; as mudanças pendentes vão junto). Se o git
  recusar, o loop fica `aguardando`. Sem `branch`: a branch atual, como antes. O aikit nunca faz push.
- **Bloqueios padrão:** os agentes não rodam `git commit/push/reset/checkout/switch/restore/stash/clean/rebase/
  branch/tag/remote`, `npm install`, `npm publish`, `sudo`, `rm -rf /` nem `rm -rf ~`, e não leem nem editam
  `.env`, `.env.local`, `.env.production`, `.env.development`, `*.pem`, `*.key`, `id_rsa`, `id_ed25519` e
  `credentials.json` (o `.env.example` fica livre). No Claude Code e no Copilot isso vai por flag; no Codex, só
  como instrução.
- **Bloqueios do projeto:** `.aikit/config.json` → `seguranca: { comandos, arquivos, urls }` soma comandos
  (prefixos), arquivos e endereços proibidos. Vão para o prompt de sistema e para as flags (`Bash(…)`, `Read/Edit(…)`,
  `WebFetch(domain:…)` no Claude Code; `shell(…)`, `read/write(…)`, `--deny-url` no Copilot).
- **Segredos nos commits:** antes de cada commit, o aikit confere os arquivos e as linhas do índice: arquivos como
  `.env`, `*.pem`, `id_rsa` e `credentials.json`, e padrões de chave privada, chave da AWS, token do GitHub,
  chaves `sk-…`, tokens do Slack, chaves do Google e do Stripe. Achou: tira tudo do índice, não commita e o loop fica
  `aguardando`, com o que foi encontrado.

### Situação de um passo

`pendente` (·, cinza) · `rodando` (spinner/▶, ciano) · `ok` (✔, verde) ·
`aviso` (!, amarelo: deu certo depois de recuperação ou com ressalva) ·
`falhou` (✖, vermelho) · `pulado` (–, cinza).

### Status do loop

`rascunho` → `pendente` → `executando` → `aguardando` / `pausado` / `falhou` /
`interrompido` → … → `concluido`.

- `rascunho`: plano gerado e ainda não aprovado (tecla `a` / botão "Aprovar").
- `executando` só vale com o vigia vivo (o pid de `vigia.pid` existe). Com o pid
  morto, as interfaces **mostram** `interrompido` (sem gravar).
- `aguardando`: precisa de uma pessoa; `ultimaExecucao.oQueFazer` diz o quê.
- `pausado`, `falhou`, `interrompido`, `aguardando`: continuar retoma do passo em
  que parou (`iteracao.passoAtual`).

Cores do status: executando ciano ▶, aguardando magenta ◉ ("AGUARDANDO VOCÊ"),
pausado amarelo ‖, falhou vermelho ✖, interrompido branco ■, concluído verde ✔,
rascunho/pendente cinza ○.

### Recuperação

Quando um passo lança erro:

1. Erro de autenticação (`not logged in`, `invalid api key`, `401`,
   `authentication failed`, `permission denied (publickey)`) → status
   `aguardando` direto, com `oQueFazer`.
2. Senão, se a iteração ainda tem recuperações (`limites.recuperacoesPorIteracao`)
   abre uma sessão do Claude com o prompt `recuperar` (resposta estruturada,
   esquema abaixo). Registra em `passos[i].recuperacoes`.
3. `precisaPessoa: true` → `aguardando` com `oQueFazer`.
4. A pós-condição do passo é conferida pelo motor: cumprida → passo `aviso`
   (detalhe `recuperado`), segue em frente. Não cumprida → o passo roda de novo,
   até `limites.tentativasPorPasso` execuções. O mesmo erro (mesma primeira
   linha, sem números) depois de uma recuperação encerra as tentativas.
5. Esgotou → passo `falhou`, loop `falhou` com `ultimaExecucao.motivo`.

### Proposta antecipada

Com `config.antecipar` (padrão `true`), quando o passo `aplicar` da etapa N
começa e a etapa N+1 não é spec pronta e ainda não tem pasta, uma sessão do
Claude em paralelo escreve `specs/<N+1>/` (prompt `antecipar`).
`agora.json.paralelo` mostra `"proposta antecipada da etapa N+1"`. O `aplicar`
espera ela terminar antes de concluir. Se falhar, a pasta é apagada. Na
iteração de N+1, o `propor` revisa o que já existe.

### Pausar e parar

`controle.json` = `{ "pausar": bool, "parar": bool, "em": ms }`.

- `pausar`: o vigia termina o passo atual, grava status `pausado` e sai.
  Pedir de novo com `pausar: false` cancela.
- `parar`: o vigia mata a sessão/comando em andamento, grava o passo como
  `pendente`, status `interrompido` com motivo `parado por uma pessoa`, e sai.

O vigia apaga o `controle.json` ao começar.

### O vigia

É um processo separado da interface, destacado, que executa o loop até o fim (ou
pausa/falha/aguardando) e grava os arquivos. Fechar a interface não para o loop.

- `node <aikit>/cli/bin/aikit.ts vigia <nome>` (cwd = raiz, `AIKIT_RAIZ` = raiz),
  iniciado pelo core (`controle.iniciar`) tanto no CLI quanto no desktop. No
  desktop, o Node é o do PATH (ou `AIKIT_NODE`), e não o do Electron.

Ao começar: confere se outro vigia vivo já roda este loop (recusa), grava
`vigia.pid`, status `executando`, `totais.execucoes += 1`,
`ultimaExecucao = { inicio }`. Ao terminar: `ultimaExecucao.fim/desfecho`, apaga
`vigia.pid`. Entre as iterações confere `controle.json`. O loop termina
`concluido` quando todas as etapas estão entregues.
`limites.iteracoesPorExecucao` > 0 limita quantas etapas uma execução entrega
(depois disso: `pausado`).

### Os agentes de IA

O aikit dirige três agentes, cada um pelo seu CLI sem tela (`core/src/agentes/`):

| `agente` | CLI | Linha de comando | Variável que troca o executável |
| --- | --- | --- | --- |
| `claude` | Claude Code | `claude -p … --output-format stream-json` | `AIKIT_CLAUDE` |
| `codex` | OpenAI Codex | `codex exec --json --sandbox workspace-write -c sandbox_workspace_write.network_access=true …` | `AIKIT_CODEX` |
| `copilot` | GitHub Copilot | `copilot -p … --allow-all-tools --no-ask-user --output-format json` | `AIKIT_COPILOT` |

- **Qual agente:** cada loop guarda o seu em `config.agente` e `config.modelo` (sem `agente`: `claude`, como nos
  loops antigos). Um loop novo nasce com a **preferência da máquina**, em `~/.aikit/preferencias.json`
  (`{ "agente": "codex", "modelos": { "codex": "…", "copilot": "auto" } }`; `AIKIT_PREFERENCIAS` troca o arquivo).
  Sem preferência, vale o primeiro agente instalado (Claude Code, Codex, Copilot). Trocar o agente de um loop
  parado: `aikit loops:agente --loop=x --agente=copilot --modelo=auto`, ou o link "trocar" no painel do desktop.
- **Pasta com vários repositórios:** sem git na raiz (ou com um git sem commits) e com subpastas de primeiro
  nível que têm `.git`, o projeto passa a ter `repositorios: ["api", "web"]`. O escopo do loop continua relativo
  à raiz (`api/src`); o aikit traduz para cada repositório. A iteração guarda a base de cada um em
  `iteracao.bases` (`{ "api": "<hash>", "web": "<hash>" }`) e `commitInicial` vira um texto
  (`api@abc1234 web@def5678`); o `commit` da etapa entregue fica no mesmo formato.
- **Projetos recentes:** `~/.aikit/projetos-recentes.json` (na mesma pasta das preferências), uma lista
  `[{ "raiz": "/caminho", "abertoEm": "ISO" }]` com no máximo 12 projetos, o último aberto primeiro. O desktop a
  usa na tela Projetos e para reabrir o último projeto quando é chamado sem `--raiz`.
- **Diferenças tratadas pelo aikit:** só o Claude Code aceita prompt de sistema, esquema de resposta e bloqueio de
  comandos por flag. Nos outros, as instruções do loop vão antes da tarefa (`<instrucoes-do-aikit>`), o esquema vira
  o pedido de um bloco ```json``` no fim da resposta, e os comandos proibidos vão como instrução (o Copilot também
  recebe `--deny-tool=shell(git commit:*),…`; o Codex não tem bloqueio por comando).
- **Custo:** só o Claude Code informa US$. Codex e Copilot registram `tokens` na sessão e `custo: 0`; o Copilot
  também registra `premium` (requisições premium gastas, do registro `result`).
- **Formato do Copilot** (`--output-format json`): um evento por linha no envelope
  `{ type, data, id, timestamp, parentId, ephemeral? }`, os mesmos eventos de sessão do `@github/copilot-sdk`.
  O aikit lê `assistant.turn_start` (turnos), `assistant.message` (`data.content`), `tool.execution_start`
  (`data.toolName`, `data.arguments`), `assistant.usage` (`data.inputTokens`, `data.outputTokens`),
  `session.error` (`data.errorType`, `data.message`, `data.statusCode`, `data.errorCode`) e o registro final
  `{ type: "result", exitCode, usage: { premiumRequests, … } }`. Conferido na saída real do CLI 1.0.117.
- **Cota esgotada** (`quota_exceeded`, "exceeded your monthly quota"): o aikit não fica tentando de novo; o loop vai
  para **aguardando você**, com a orientação de esperar a renovação, aumentar o limite ou trocar o agente.
- Conferir antes de iniciar: o agente do loop precisa estar instalado na máquina.

A seguir, os detalhes do Claude Code; os outros seguem o mesmo ciclo.

### O Claude Code

Cada sessão é um processo novo, sem memória:

```
claude -p "<prompt>\n\n[aikit] tarefa=<tipo> spec=<pasta absoluta da spec ou vazio>"
  --output-format stream-json --verbose
  --append-system-prompt "<sistema.md preenchido>"
  --dangerously-skip-permissions
  --disallowedTools "Bash(git commit:*)" "Bash(git push:*)" "Bash(git reset:*)" "Bash(git checkout:*)" "Bash(git stash:*)" "Bash(git clean:*)" "Bash(npm install:*)"
  [--model <config.modelo>] [--json-schema '<esquema>']
```

`tarefa` ∈ `planejar | propor | tarefas | antecipar | aplicar | corrigir | recuperar`.
A última linha `[aikit] …` existe para o Claude falso dos testes; o Claude real
a ignora. O executável vem de `AIKIT_CLAUDE` (padrão `claude`); se terminar em
`.ts`/`.js`/`.mjs`, roda com `node`. O stream fica em `.execucao/sessoes/<HHmmss>-<rotulo>.jsonl`.

Leitura do stream-json (uma linha por evento):
- `{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Edit","input":{"file_path":"..."}}]}}`
  → atividade `ferramenta` (`ferramenta` = name, `texto` = `input.command ?? file_path ?? pattern ?? path ?? description`, sem o prefixo da raiz).
- `{"type":"assistant","message":{"content":[{"type":"text","text":"..."}]}}` → atividade `texto`.
- `{"type":"result","is_error":false,"total_cost_usd":0.41,"num_turns":12,"result":"...","structured_output":{...}}`
  → fim da sessão. Sem `structured_output`, procura o último bloco `{...}` no `result`.

Sessão com erro (código ≠ 0 ou `is_error`) é tentada de novo depois de 30 s e
2 min (10 min se for limite de uso: `rate limit|usage limit|overloaded|429|529`).
Limites: `sessaoMin` (encerra), `sessaoOciosaMin` sem nenhuma linha (encerra e
tenta de novo).

Esquemas das respostas estruturadas:

- `planejar`: `{ titulo, regras, foraDoEscopo, escopo: string[], prefixoCommit, verificacoes: [{ rotulo, comando, pasta, esteira? }], fases: [{ nome, etapas: [{ titulo, assunto, descricao }] }] }`
- `propor` / `tarefas` / `antecipar`: `{ titulo, comparacao }`
- `recuperar`: `{ resolvido: bool, causa, oQueFez, precisaPessoa: bool, oQueFazer }`

Os prompts ficam em `core/src/loops/prompts/*.md`, com marcadores `{{NOME}}`.

## `loop.json`

```jsonc
{
  "formato": 1,
  "nome": "app-mobile",                 // kebab-case, nome da pasta
  "titulo": "App mobile de finanças",
  "criadoEm": "2026-10-27T10:50:00.000Z",
  "status": "executando",
  "origem": "objetivo",                 // "objetivo" (planejado pelo Claude) | "specs" (specs prontas)
  "objetivo": "texto livre",
  "config": {
    "agente": "claude",                 // claude | codex | copilot (sem valor: claude)
    "modelo": "",                       // vazio = padrão do agente
    "qualidade": { "criterios": true, "revisar": true, "exigirTestes": false },   // sem o campo: desligadas
    "branch": "aikit/app-mobile",       // sem o campo: a branch atual
    "orcamento": { "custo": 30, "horas": 4 },   // sem o campo: sem limite
    "aprovarFases": true,               // para ao fim de cada fase para uma pessoa aprovar (padrão nos loops novos)
    "escopo": ["apps/mobile"],          // vazio = repositório inteiro
    "prefixoCommit": "feat(mobile)",
    "verificacoes": [{ "id": "tipos", "rotulo": "Tipos", "comando": "npm run check-types", "pasta": "." }],
    "regras": "markdown",
    "foraDoEscopo": "markdown",
    "antecipar": true,
    "limites": {                        // só o que difere do padrão
      "tentativasPorPasso": 3, "recuperacoesPorIteracao": 4, "correcoes": 3,
      "continuacoes": 2, "tarefasPorSessao": 8, "sessaoMin": 60,
      "sessaoOciosaMin": 10, "comandoMin": 15, "iteracoesPorExecucao": 0
    }
  },
  "fases": [
    { "nome": "Fundamentos", "etapas": [
      { "numero": 1, "titulo": "Estrutura do monorepo", "assunto": "estrutura-monorepo",
        "descricao": "…", "spec": "01-estrutura-monorepo", "specPronta": false,
        "status": "entregue",           // "pendente" | "entregue"
        "commit": "a1b2c3d", "duracaoMs": 812000, "custo": 2.31,
        "entregueEm": "…", "iteracao": 1,
        "passos": [{ "id": "propor", "situacao": "ok", "duracaoMs": 134000, "custo": 0.41, "tentativas": 1,
                     "detalhe": "6 tarefas", "recuperacoes": [] }],
        "sessoes": [ /* as sessões da iteração que entregou a etapa, no formato de agora.json */ ] }
    ] }
  ],
  "iteracao": {                         // null entre etapas
    "numero": 8, "etapa": 8, "inicio": "…", "commitInicial": "sha", "passoAtual": 3,
    "titulo": "repositório de lançamentos com filtro por período",
    "passos": [
      { "id": "propor", "situacao": "ok", "duracaoMs": 134000, "custo": 0.41, "tentativas": 1, "detalhe": "" },
      { "id": "partida", "situacao": "aviso", "duracaoMs": 161000, "custo": 0.58, "tentativas": 2, "detalhe": "recuperado",
        "recuperacoes": [{ "numero": 1, "erro": "…", "causa": "…", "oQueFez": "…", "resolvida": true,
                           "precisaPessoa": false, "custo": 0.22, "em": "…" }] }
    ]
  },
  "totais": { "duracaoMs": 0, "custo": 0, "execucoes": 0, "iteracoes": 0, "entregues": 0,
              "sessoes": 0, "turnos": 0, "verificacoes": 0, "correcoes": 0,
              "recuperacoes": 0, "recuperacoesResolvidas": 0, "falhas": 0, "commits": 0 },
  "ultimaExecucao": { "inicio": "…", "fim": "…", "desfecho": "pausado", "motivo": "…", "oQueFazer": "…" }
}
```

A pasta da spec de uma etapa é `specs/<spec>` com `spec = NN-assunto` (NN com 2
dígitos). Tarefas: linhas `^\s*[-*] \[( |x|X)\] (.+)$` do `tarefas.md`.

### Criar um loop

- **De um objetivo**: sessão `planejar` (só leitura) → `loop.json` com
  `status: "rascunho"`. Aprovar → `pendente`.
- **De specs prontas**: uma pasta com arquivos `.md`. Cada arquivo (ou subpasta
  com `proposta.md`/`spec.md`/`README.md`) é uma etapa, em ordem alfabética; se a
  pasta tiver subpastas que só contêm `.md`, cada subpasta é uma fase. O título
  vem do primeiro `# ` do arquivo. O conteúdo é copiado para
  `specs/NN-assunto/proposta.md`; se ele tiver checklist (`- [ ]`), as linhas
  viram o `tarefas.md`. Nasce `pendente` (já aprovado), com `specPronta: true`.

## `agora.json`

```jsonc
{
  "pid": 4242, "atualizadoEm": 1761562364000,
  "iteracao": 8, "etapa": 8, "passo": 3, "passoDesde": 1761561892000,
  "tarefas": { "feitas": 5, "total": 12, "atual": "filtro por período" },
  "atividades": [ { "em": 1761562327000, "tipo": "ferramenta", "ferramenta": "Edit", "texto": "src/repos/lancamento.repo.ts" },
                  { "em": 1761562351000, "tipo": "texto", "texto": "2 testes falhando em findByPeriodo; ajustando o filtro" } ],
  "sessoes": [ { "rotulo": "aplicar-1", "passo": "aplicar", "tentativa": 1, "ok": true, "custo": 0.62,
                 "turnos": 23, "duracaoMs": 412000, "inicio": 1761561892000, "fim": 1761562304000, "erro": "" } ],
  "sessaoAtual": { "rotulo": "aplicar-2", "passo": "aplicar", "inicio": 1761562304000, "turnos": 7 },
  "paralelo": "proposta antecipada da etapa 9",
  "aviso": "", "espera": ""
}
```

`atividades` guarda as últimas 50; `sessoes` as da iteração atual.

## `eventos.jsonl`

```json
{"em":1761562327000,"nivel":"passo","texto":"Aplicar a spec","etapa":8,"passo":"aplicar"}
```

`nivel` ∈ `info | ok | aviso | erro | passo | claude | comando | saida`.
Rótulos e cores: INFO (padrão), OK (verde), AVISO (amarelo), ERRO (vermelho),
PASSO (negrito), CLAUDE (negrito; texto em itálico), COMANDO (ciano), SAÍDA (cinza).

## `config.json`

```jsonc
{
  "esteira": {
    "estagios": [
      { "id": "unitarios", "nome": "Unitários", "tipo": "unitario", "paralelo": true, "suites": [
        { "id": "backend", "nome": "backend", "comando": "./mvnw -q test", "pasta": "backend" },
        { "id": "frontend", "nome": "frontend", "comando": "npm test", "pasta": "frontend" } ] },
      { "id": "funcionais", "nome": "Funcionais", "tipo": "funcional", "suites": [
        { "id": "e2e", "nome": "telas", "comando": "npx playwright test", "pasta": "frontend", "opcional": false } ] },
      { "id": "integrados", "nome": "Integrados", "tipo": "integrado",
        "antes": "docker compose up -d", "depois": "docker compose down",
        "suites": [ { "id": "banco", "nome": "banco real", "comando": "./mvnw -q verify -Pintegracao", "pasta": "backend" } ] }
    ]
  },
  "menu": [
    { "grupo": "Dados", "itens": [
      { "id": "migracoes", "nome": "migrações", "descricao": "Roda as migrações pendentes",
        "comando": "npm run db:migrate", "palavras": ["banco", "db"] } ] }
  ]
}
```

Cada item do `menu` pode ter ainda `itens` (lista do mesmo formato: o item abre um
submenu com a trilha "Menu principal › nome"), `etiqueta: { "texto", "cor" }`
(etiqueta fixa à direita; cor `green|yellow|red|cyan|magenta|gray`, por exemplo
"✔ executado" em verde ou "pendente" em amarelo) e `indisponivel` (motivo; o
item fica apagado). `comando` é opcional: item sem comando e sem itens fica
indisponível.

## Esteira de testes

Três **tipos** de teste: `unitario`, `funcional` e `integrado`. A esteira é uma
lista de **estágios** em sequência; cada estágio tem um tipo e as suas **suítes**
(comandos do projeto), em sequência ou em paralelo (`paralelo: true`). Pode-se
rodar a esteira completa ou só alguns tipos (`aikit testes --tipos=unitario,funcional`).

- Cada suíte roda `comando` no shell (`sh -c` / `cmd /c`) em `<raiz>/<pasta>`
  (padrão: a raiz), com `AIKIT_TIPO=<tipo>`.
- `antes` (opcional) prepara o ambiente do estágio. Se falhar, o estágio falha e
  as suítes ficam `pulado`.
- `depois` (opcional) desfaz o ambiente. Roda **sempre** que o `antes` rodou,
  mesmo com falha; se falhar, vira aviso.
- Suíte que falha: se `opcional`, vira **aviso** e a esteira segue; senão a
  esteira **falha** e tudo o que vem depois fica `pulado`.
- Linhas da saída com `warn`/`aviso`/`warning` viram avisos (até 20).
- Cancelar (ctrl+c no CLI, botão no desktop) mata o comando em andamento; o
  desfecho fica `cancelado`.

Registro (`testes/<id>.json`, gravado durante a execução, no máx. 4x/s):

```jsonc
{
  "id": "20261128-143012-unitario-funcional", "origem": "loop app-web",   // "manual" ou "loop <nome>"
  "tipos": ["unitario", "funcional"],                                     // vazio = esteira completa
  "inicio": "…", "fim": "…", "branch": "feat/x", "commit": "a1b2c3d", "quem": "Fulana",
  "desfecho": "falha",                 // executando | sucesso | avisos | falha | cancelado
  "mensagem": "Funcionais › telas falhou (código 1): FAIL login.spec.ts", "avisos": ["…"],
  "log": ".aikit/testes/<id>.log",
  "falha": { "estagio": "Funcionais", "suite": "telas", "comando": "npx playwright test", "pasta": "frontend", "cauda": ["…"] },
  "estagios": [ { "id": "integrados", "nome": "Integrados", "tipo": "integrado", "paralelo": false,
    "preparo": { "id": "antes", "nome": "preparar ambiente", "comando": "…", "pasta": ".", "situacao": "ok", "saida": [] },
    "suites": [ { "id": "banco", "nome": "banco real", "comando": "…", "pasta": "backend", "situacao": "pulado",
                  "inicio": 0, "fim": 0, "duracaoMs": 0, "detalhe": "", "saida": ["últimas 60 linhas"] } ],
    "encerramento": { "id": "depois", "nome": "encerrar ambiente", "comando": "…", "pasta": ".", "opcional": true, "situacao": "ok", "saida": [] } } ]
}
```

Linhas do log: `[HH:MM:SS] [estágio › suíte] texto`. Situações de uma suíte:
`pendente` (○), `rodando` (spinner), `ok` (✔), `aviso` (!), `falhou` (✘), `pulado` (–).

### A esteira nas verificações do loop

Uma verificação do loop pode rodar a esteira em vez de um comando:

```jsonc
{ "id": "testes", "rotulo": "Testes", "comando": "aikit testes --tipos=unitario,funcional", "pasta": ".", "esteira": ["unitario", "funcional"] }
```

Com `esteira`, os passos `partida` e `verificar` rodam esses estágios (registro
com `origem: "loop <nome>"`) e o `comando` só descreve. Se uma suíte falha, a
correção do Claude recebe o comando, a pasta e a saída **daquela suíte**. Os
prompts listam as suítes de cada estágio, para o Claude saber como rodar cada uma.

Um loop de specs prontas num projeto com esteira nasce com essa verificação
(unitários e funcionais). O planejador recebe a esteira do projeto e prefere
verificações de esteira, deixando os integrados para onde fizer sentido.

## Testes do motor sem o Claude

`core/scripts/agente-falso.ts` imita o `claude -p`: lê a linha `[aikit]` do
prompt, emite um stream-json plausível (com atrasos de `AIKIT_FALSO_ATRASO` ms,
padrão 150) e faz o trabalho mínimo de cada tarefa (escreve a spec, marca
tarefas, devolve o plano). Os testes usam `AIKIT_CLAUDE=<aikit>/core/scripts/agente-falso.ts`.
