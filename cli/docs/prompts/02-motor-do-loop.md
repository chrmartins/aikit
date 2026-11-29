Implemente o **motor do loop** em `src/loops/`, sem Ink, seguindo `tools/FORMATO.md`: plano em fases e
etapas (de um objetivo, planejado pelo Claude, ou de uma pasta de specs prontas), os 7 passos de cada
etapa com as pós-condições, sessões `claude -p` com stream-json, recuperação de falhas, proposta da
próxima etapa em paralelo, pausar/parar, e o **vigia** que roda o loop em segundo plano.

Escreva um prompt `.md` para cada tarefa do Claude citada no FORMATO e o `scripts/agente-falso.ts`
para testar sem gastar tokens. Adicione os comandos sem tela `loops`, `loops:new`, `loops:approve`,
`loops:start`, `loops:status`, `loops:log`, `loops:pause`, `loops:stop`.
