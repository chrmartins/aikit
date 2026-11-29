Passo **APLICAR A SPEC** do loop `{{LOOP}}`: etapa {{NUMERO}} de {{TOTAL}},
spec `{{PASTA_SPEC}}`.

Esta sessão começa com **contexto limpo** e implementa só uma parte da spec: o
**lote {{LOTE}}**, com estas tarefas do `tarefas.md`:

{{TAREFAS}}

- Antes de começar, leia `proposta.md` e `tarefas.md` e veja o que as sessões
  anteriores já fizeram (tarefas marcadas e `git status`/`git diff`). Não refaça
  o que está pronto.
- Implemente **só as tarefas deste lote**, na ordem, marcando cada uma como
  concluída (`- [x]`) no `tarefas.md` assim que terminar.
- Se uma tarefa estiver ambígua, escolha a solução mais próxima do que o código
  já faz e registre na `proposta.md` ("Decisões tomadas sem consulta").
- Se uma tarefa for inviável, reescreva-a no `tarefas.md` explicando o motivo e
  marque-a como concluída, em vez de parar.
- **Só marque `[x]` o que estiver feito de verdade.** O aikit confere a entrega:
  se nenhum arquivo mudar, se um arquivo de teste sumir ou se um teste for
  desativado, o passo falha.
- Uma tarefa de teste só está feita quando o teste existe, roda e passa, e
  cobre o critério de aceite que ela cita.
- **Nunca apague, pule nem desative testes** (`.skip`, `.only`, `xit`,
  `@Disabled`, `@Ignore`…) para fazer a verificação passar: corrija o código.
- Ao terminar o lote, rode as verificações ligadas ao que mudou e corrija o que
  quebrar. A verificação completa roda depois, pelo aikit:

{{VERIFICACOES}}

**Memória:** se descobrir algo não óbvio que a próxima sessão precisa saber (uma
armadilha, um comando que funciona, uma convenção do projeto), acrescente uma
linha em `{{APRENDIZADOS}}`: `- [etapa {{NUMERO}} · aplicar] o aprendizado`.
