# aikit

Ferramenta de desenvolvimento com IA para **qualquer aplicação**: um agente de IA (Claude Code, OpenAI Codex ou GitHub Copilot, o que estiver instalado na máquina) implementa o
projeto etapa por etapa, sozinho, seguindo um grafo bem definido, e uma **esteira de testes** confere
cada entrega. Por enquanto, dois fluxos: **desenvolver** e **testar**. Nada de deploy.

Tudo em **TypeScript**:

| pasta | o quê | stack |
| --- | --- | --- |
| [`core/`](core) | o motor: loops, vigia, sessões do Claude, esteira de testes, formato em disco | Node 22.18+ |
| [`cli/`](cli) | interface de terminal | React 19 + [Ink](https://github.com/vadimdemedes/ink) |
| [`desktop/`](desktop) | aplicação desktop | [Electron](https://www.electronjs.org) + React 19 + Vite |
| [`FORMATO.md`](FORMATO.md) | o contrato: o que fica em `.aikit/` e a semântica do motor | |

As duas interfaces usam **o mesmo motor** (`core/`) e o mesmo `.aikit/` do projeto: dá para criar um loop
no terminal, acompanhá-lo no desktop e pausar de qualquer um dos dois.

## Desenvolver: engenharia de loop + grafo

Um **loop** entrega um objetivo grande sem participação humana:

```
plano ─▶ FASES ─▶ ETAPAS (uma spec cada) ─▶ ITERAÇÃO com 8 passos fixos
                                            Propor a spec
                                            Verificar ponto de partida   (comandos ou a esteira de testes)
                                            Commit da proposta
                                            Aplicar a spec               (lotes de tarefas, sessões novas)
                                            Verificar a mudança          (+ correções pelo agente)
                                            Revisar a entrega            (sessão independente; ajustes viram tarefas)
                                            Arquivar a spec
                                            Commit da entrega
```

- O plano vem de **um objetivo** (o Claude estuda o repositório e propõe fases e etapas; você aprova) ou
  de **specs prontas** (uma pasta de `.md`, cada arquivo uma etapa).
- Cada passo tem uma **pós-condição** conferida pelo aikit. Quando um passo falha, uma sessão de
  **recuperação** do Claude tenta corrigir, e é a pós-condição, e não a resposta do agente, que decide se
  resolveu. O que só uma pessoa resolve vira **aguardando você**, com o que fazer.
- Enquanto uma etapa é implementada, a spec da próxima já é escrita **em paralelo**.
- Tudo roda num **vigia** em segundo plano: fechar a interface não para o loop; continuar retoma do passo
  exato em que parou.
- Os commits são **locais**, restritos ao escopo e feitos numa **branch própria** (`aikit/<nome>`). O aikit nunca faz push.
- **Garantias de qualidade:** cada spec tem critérios de aceite (dado / quando / então) com tarefas de teste; o
  Aplicar só termina se algum arquivo mudou, nenhum teste sumiu e nenhum teste foi desativado; um passo **Revisar**,
  com uma sessão independente, confere a entrega contra a spec e aponta o teste que prova cada critério de aceite; o
  aikit confere no disco que esse teste existe, e critério sem prova vira tarefa.
- **Plano editável:** com o loop parado, dá para incluir, editar, mover e remover etapas pendentes e fases; o que já foi
  entregue fica travado, e cada mudança fica registrada.
- **Aprovação por fase** (ligada por padrão): o loop para ao fim de cada fase para você revisar. Aprovou, ele segue; pediu
  ajustes, eles viram uma etapa nova no fim da fase e a fase volta para a revisão.
- **Orçamento por loop:** limites de custo (US$), tempo, tokens e requisições premium. Ao atingir um deles, nenhuma
  sessão nova começa e o loop pausa, dizendo o que fazer.
- **Memória do projeto:** cada loop anota seus aprendizados (o que as sessões descobrem e as recuperações que
  resolveram) e toda sessão recebe essa memória. As **skills** do projeto (`.claude/skills/`) ensinam "como fazemos
  aqui" a qualquer agente; o aikit gera as skills a partir do código (em `.github/skills/` com o Copilot), escreve um `AGENTS.md` quando o projeto
  não tem nenhuma instrução para agentes (comum em projetos antigos) e consolida os aprendizados em skills.
- **Segurança:** comandos perigosos e arquivos de segredo (`.env`, chaves) bloqueados para o agente, bloqueios do
  próprio projeto (`seguranca` no `.aikit/config.json`) e checagem de segredos antes de cada commit.

## Testar: a esteira

```
Unitários (back ∥ front) ─▶ Funcionais ─▶ Integrados (prepara o ambiente → testa → desfaz)
```

A esteira é declarada em `.aikit/config.json`: estágios de um tipo (`unitario`, `funcional`,
`integrado`), cada um com suítes que são comandos do seu projeto (Maven, Gradle, npm, pytest…). Uma falha
para a esteira; suítes `opcional` viram aviso; o `depois` de um estágio (ex.: `docker compose down`) roda
sempre. Cada execução fica registrada em `.aikit/testes/`.

Os loops usam a mesma esteira: uma verificação com `"esteira": ["unitario", "funcional"]` faz o
`partida` e o `verificar` de cada etapa rodarem esses estágios, e a correção do Claude recebe a saída da
suíte que falhou.

## Começar

Pré-requisitos: **Node 22.18+**, **git** no projeto e **pelo menos um agente** instalado e logado:
[Claude Code](https://claude.com/claude-code) (`claude`), [OpenAI Codex](https://www.npmjs.com/package/@openai/codex)
(`codex`) ou [GitHub Copilot CLI](https://www.npmjs.com/package/@github/copilot) (`copilot`).

## Agente e modelo

Cada máquina escolhe o seu agente e o modelo dele (menu **agente de IA** no CLI, tela **Status** no desktop, ou
`aikit agente --usar=codex --modelo=…`). A escolha fica em `~/.aikit/preferencias.json` e vale para os loops novos.
Cada loop guarda o agente e o modelo com que foi criado e pode trocar quando estiver parado (link **trocar** no painel
do desktop ou `aikit loops:agente`). Só o Claude Code informa o custo em dólares; com Codex e Copilot o aikit mostra os tokens. Na tela **Status**
(ou `aikit cotacao` e `aikit agente:preco`) ficam a cotação do dólar e o preço do token de cada agente, já preenchidos
com valores de referência: o gasto aparece também em reais (`$ 2,00 · ≈ R$ 11,18`, `2.000.000 tokens · ≈ R$ 33,54`).

Da pasta do aikit:

```bash
npm run cli -- --raiz /caminho/da/aplicacao       # terminal
npm run desktop -- --raiz /caminho/da/aplicacao   # desktop
```

Na primeira vez o aikit instala as próprias dependências (`npm install` dentro da pasta do aikit) e o
desktop compila a interface (`desktop/dist/`). Para recompilar o desktop depois de mudar o código:
`npm run desktop -- --compilar`.

O projeto aberto é a raiz do repositório git da pasta indicada. No CLI, sem `--raiz`, é a pasta de onde o npm
foi chamado. No desktop, sem `--raiz`, é o último projeto usado; na primeira vez ele abre na tela **Projetos**,
com **Abrir pasta…** (explorador de arquivos) e a lista de recentes.

### Usar num projeto que já existe

1. Abra a pasta do projeto (tela **Projetos** no desktop, ou `--raiz` no CLI). Ela precisa ser um repositório git.
2. **Detectar os testes** (desktop), menu **criar config** (CLI) ou `aikit init`: o aikit lê `package.json`
   (npm/pnpm/yarn), `pom.xml`/`mvnw`, Gradle, pytest, Go, Cargo e .NET, na raiz ou nas subpastas de primeiro
   nível (backend e frontend no mesmo repositório), e grava a esteira em `.aikit/config.json`. Se nada for
   reconhecido, grava um exemplo. Nunca sobrescreve um config existente.
3. Opcional: **Gerar skills do código** (Memória do projeto), para os agentes seguirem as convenções do projeto.
4. **Novo loop** com o objetivo da melhoria. O plano para no rascunho até você aprovar, e cada fase pede aprovação.

### Pasta com vários repositórios

Uma pasta sem git (ou com um `git init` ainda sem commits) que tem repositórios nas subpastas de primeiro nível,
como `financas/` com `backend/` e `frontend/`, abre como **um projeto com vários repositórios**. Um loop só
pode atravessar os dois (o endpoint no backend e a tela no frontend):

- o agente trabalha na pasta inteira e sabe que são repositórios independentes;
- a branch `aikit/<nome>` é criada em cada repositório (as suas branches não são tocadas);
- cada etapa commita, em cada repositório, o que mudou nele, com a mesma mensagem; a checagem de segredos
  confere todos antes do primeiro commit (ou todos commitam, ou nenhum);
- a conferência da entrega (arquivos mudados, testes que somem ou são desativados) olha todos;
- a esteira detectada roda os testes de cada subpasta;
- a pasta `.aikit/` fica na raiz, fora dos repositórios, então a proposta de cada etapa não é commitada.

Abrir uma das subpastas continua funcionando como um projeto comum.

Sem gastar tokens (um agente falso imita os três CLIs e faz o trabalho mínimo de cada passo):

```bash
export AIKIT_CLAUDE=/caminho/do/aikit/core/scripts/agente-falso.ts   # idem AIKIT_CODEX e AIKIT_COPILOT
```

## Medir o próprio aikit

Três cenários de referência (`avaliacao/cenarios/`) rodam do começo ao fim numa pasta temporária, com testes de aceite
escondidos do agente. Cada relatório guarda a versão dos prompts, para saber se uma mudança melhorou ou piorou:

```bash
aikit avaliar --agente=claude --repeticoes=3 --confirmar   # gasta tokens
aikit avaliar:comparar
```

## Desenvolvimento do próprio aikit

```bash
npm install          # uma vez, na pasta do aikit (workspaces: core, cli, desktop)
npm test             # motor (com o Claude falso), esteira e telas do CLI
npm run check-types  # tsc nos três pacotes
```

Detalhes: [`cli/README.md`](cli/README.md) · [`desktop/README.md`](desktop/README.md) · [`FORMATO.md`](FORMATO.md).
