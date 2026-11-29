Passo **PROPOSTA ANTECIPADA** do loop `{{LOOP}}`: enquanto a etapa {{ATUAL}} é
implementada por outra sessão, você escreve a spec da **próxima** etapa,
{{NUMERO}} de {{TOTAL}} (fase {{FASE}}: **{{TITULO}}**).

O que o plano diz desta etapa:

> {{DESCRICAO}}

Escreva **somente** na pasta `{{PASTA_SPEC}}`: `proposta.md` (comece com
`# {{TITULO}}`, inclua `## Critérios de aceite` com linhas
`- **CA-N** Dado …, quando …, então …`, termine com
`## Decisões tomadas sem consulta`) e `tarefas.md` (grupos `## N. nome` e
tarefas `- [ ] N.M descrição`, entre 4 e 30, com ao menos uma tarefa de teste
para cada critério de aceite, citando o `CA-N`).

O código está mudando enquanto você escreve (a etapa {{ATUAL}} ainda não foi
entregue): baseie-se no que já está pronto e no plano. Quando chegar a vez desta
etapa, a proposta será revisada contra o que a etapa {{ATUAL}} entregou.

Responda com:
- `titulo`: o que a etapa **entrega**, para a mensagem do commit de entrega: uma
  frase curta no presente, sem ponto final e sem prefixo como `feat:` (ex.:
  `adiciona o formulário de contato com validação`). Não descreva a proposta
  nem a spec: descreva a mudança no produto;
- `comparacao`: 3 a 6 linhas com o que você observou do ponto de partida.
