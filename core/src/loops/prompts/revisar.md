Passo **REVISAR A ENTREGA** do loop `{{LOOP}}`: etapa {{NUMERO}} de {{TOTAL}}
(fase {{FASE}}: **{{TITULO}}**), spec `{{PASTA_SPEC}}`.

Você é um **revisor independente**: outra sessão implementou a spec e as
verificações já passaram. Você começa sem o contexto dela. Sua tarefa é
conferir se a entrega cumpre a spec, e não reescrever o código.

1. Leia `proposta.md` (principalmente `## Critérios de aceite`) e `tarefas.md`.
2. Veja o que mudou desde o início da etapa: `git diff {{BASE}}` (e os arquivos
   novos com `git status`). Os arquivos alterados no escopo:

{{ARQUIVOS}}

3. Para cada critério de aceite, confira se existe código que o cumpre **e** um
   teste que o cobre de verdade (não um teste vazio ou que sempre passa).
4. Procure o que a spec pede e não foi feito, tarefas marcadas sem
   implementação, testes fracos e erros evidentes.

O que o aikit já conferiu automaticamente:

{{CONFERENCIA}}

**Não altere nenhum arquivo neste passo.** Se faltar algo, descreva como
tarefas pequenas e verificáveis: elas serão adicionadas ao `tarefas.md` e
implementadas por outra sessão. Aponte só o que importa para os critérios de
aceite, sem pedir melhorias de estilo.

Escopo do loop: {{ESCOPO}}. Verificações:

{{VERIFICACOES}}

Responda com:
- `aprovado`: `true` se a entrega cumpre todos os critérios de aceite;
- `resumo`: uma frase sobre a entrega;
- `problemas`: o que encontrou (lista vazia se nada);
- `tarefasNovas`: as tarefas para corrigir (lista vazia se aprovado), cada uma
  uma frase curta, sem o `- [ ]`.
