Quero que você desenhe a interface de terminal de uma ferramenta CLI que acompanha a execução de um "loop": um processo longo e automático, que pode levar horas, em que um agente de IA implementa um projeto por partes. A ideia é implementar depois com Ink (React para terminal), então pense em caixas, texto, cores ANSI e caracteres Unicode. Nada de gráficos de pixel.

Como o processo funciona:
- Um loop tem um plano dividido em FASES (ex.: "Fundamentos", "Dados", "Telas").
- Cada fase tem ETAPAS numeradas. Cada etapa é uma entrega (ex.: "3. Tela de login").
- Cada etapa roda numa ITERAÇÃO com passos fixos: Propor a spec → Verificar ponto de partida → Commit da proposta → Aplicar a spec → Verificar a mudança → Arquivar a spec → Commit da entrega.
- Cada passo tem uma situação: pendente (·), rodando (▶), ok (✔), aviso (!), falhou (✖) ou pulado (–), além de duração, custo em US$ e número de tentativas. Quando um passo falha, abre uma "recuperação", em que o agente tenta corrigir sozinho.
- O loop como um todo tem um status: executando, aguardando (precisa de uma pessoa), pausado, falhou, interrompido ou concluído.

Quero duas telas:

1. PAINEL PRINCIPAL: quem bate o olho precisa entender na hora onde o processo está.
   - Cabeçalho com o nome do loop, o status (ícone e cor), o tempo total, o custo total e a barra de progresso geral (ex.: 7/18 etapas).
   - Coluna lateral com as fases e as etapas, cada fase com seu progresso (3/4), cada etapa com seu marcador. A etapa em andamento fica destacada.
   - Área central com a etapa atual: título, os passos da iteração em lista vertical (marcador, nome, duração, custo), o passo rodando com spinner e, quando houver, o progresso das tarefas ("Aplicar a spec · 5/12 tarefas").
   - Embaixo, as últimas 5 ou 6 atividades do agente (ferramenta usada ou texto curto) e uma linha de aviso quando o loop estiver "aguardando" e dizendo o que a pessoa precisa fazer.
   - Rodapé com os atalhos: [p] pausar, [l] logs, [d] detalhes, [q] sair.

2. TELA DE DETALHE / LOGS: aberta a partir de um passo ou da etapa.
   - Log completo e rolável, com hora e nível colorido (info, ok, aviso, erro, passo, claude, comando, saída).
   - Filtro por nível e busca simples.
   - Ao lado ou em cima, um resumo do passo: tentativas, sessões do agente (duração, custo, turnos) e as recuperações (erro, causa, o que foi feito, se resolveu).

Restrições: precisa funcionar num terminal de 100 colunas e se adaptar a 80 colunas (nesse caso a lateral vira uma linha do tipo "Fundamentos 3/3 · Dados 1/4"). Use poucas cores e com significado: verde ok, ciano rodando, amarelo aviso/pausado, vermelho falha, magenta aguardando, cinza pendente. Mostre os mockups com dados de exemplo realistas (um loop no meio da fase 2, com um passo que já passou por uma recuperação) e, se puder, o esqueleto dos componentes Ink.
