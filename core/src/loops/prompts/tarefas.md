Passo **PROPOR A SPEC** do loop `{{LOOP}}`: etapa {{NUMERO}} de {{TOTAL}}
(fase {{FASE}}: **{{TITULO}}**).

Esta etapa veio de uma **spec pronta**, escrita por uma pessoa, em
`{{PASTA_SPEC}}/proposta.md`. Não altere a proposta.

Leia a proposta e o código envolvido e crie `{{PASTA_SPEC}}/tarefas.md`:

1. Comece com a seção `## Critérios de aceite`, com os critérios que a proposta
   pede (ou que se deduzem dela), um por linha:
   `- **CA-N** Dado <situação>, quando <ação>, então <resultado observável>`.
2. Depois, a lista de tarefas que implementa a proposta inteira: grupos
   `## N. nome do grupo` e tarefas `- [ ] N.M descrição curta e verificável`,
   entre 4 e 30, em ordem de execução, com ao menos uma tarefa de teste para
   cada critério, citando o `CA-N`.
Não altere código da aplicação neste passo.

Responda com:
- `titulo`: o que a etapa **entrega**, para a mensagem do commit de entrega: uma
  frase curta no presente, sem ponto final e sem prefixo como `feat:` (ex.:
  `adiciona o formulário de contato com validação`). Não descreva a proposta
  nem a spec: descreva a mudança no produto;
- `comparacao`: 3 a 6 linhas com o que você observou do ponto de partida.
