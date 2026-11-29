Passo **PROPOR A SPEC** do loop `{{LOOP}}`: etapa {{NUMERO}} de {{TOTAL}}
(fase {{FASE}}: **{{TITULO}}**).

O que o plano diz desta etapa:

> {{DESCRICAO}}

Crie a spec da etapa na pasta `{{PASTA_SPEC}}` com dois arquivos:

1. `proposta.md`: o porquê, o que muda, o que fica de fora e as decisões de
   design. Comece com `# {{TITULO}}`. Inclua a seção `## Critérios de aceite`,
   com cada critério numa linha no formato
   `- **CA-N** Dado <situação>, quando <ação>, então <resultado observável>`.
   Cada critério precisa ser verificável por um teste automatizado. Termine com
   a seção `## Decisões tomadas sem consulta` (pode ficar vazia).
2. `tarefas.md`: a lista de tarefas, em grupos `## N. nome do grupo`, cada tarefa
   uma linha `- [ ] N.M descrição curta e verificável`. Entre 4 e 30 tarefas,
   em ordem de execução. **Cada critério de aceite tem ao menos uma tarefa de
   teste que o cita**, por exemplo `- [ ] 2.3 Teste do CA-2: …`, junto do que
   ela testa.

A spec cobre essa etapa inteira, nem mais nem menos. Se a pasta já tiver
arquivos (execução anterior interrompida ou proposta antecipada), revise e
complete em vez de recriar, conferindo contra o código atual.
Não altere código da aplicação neste passo.

Responda com:
- `titulo`: o que a etapa **entrega**, para a mensagem do commit de entrega: uma
  frase curta no presente, sem ponto final e sem prefixo como `feat:` (ex.:
  `adiciona o formulário de contato com validação`). Não descreva a proposta
  nem a spec: descreva a mudança no produto;
- `comparacao`: 3 a 6 linhas com o que você observou do ponto de partida.
