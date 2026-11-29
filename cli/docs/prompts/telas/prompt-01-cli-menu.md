Quero que você desenhe a tela inicial (o menu) de uma ferramenta CLI interna de desenvolvimento, que depois vou implementar com Ink (React para terminal). Pense em caixas com borda arredondada, texto, cores ANSI e caracteres Unicode. Nada de gráficos de pixel.

A ferramenta junta, num lugar só, as tarefas do dia a dia de um projeto: rodar processos automáticos com IA (os "loops", que executam um plano em grafo de fases e etapas), testes, migrações de dados, deploy e administração. O menu é a porta de entrada para tudo isso.

O que a tela precisa ter:

- CABEÇALHO: o nome da ferramenta em letras grandes de ASCII art, com degradê (laranja → coral → rosa → roxo), e a versão alinhada à direita. Embaixo, numa linha, a pasta do projeto (com ~ no lugar da home) e a branch atual do git.
- MENU EM GRUPOS: cada grupo com um título discreto e os itens embaixo. Cada item tem um nome curto e uma descrição de uma linha em cinza. Exemplo de grupos e itens:
  - Desenvolvimento: novo loop · loops · testes integrados
  - Dados: migrações e ajustes de dados (abre um submenu)
  - Infraestrutura: deploy homologação · deploy produção · administradores (submenu) · usuários de teste (submenu) · service account
  - Configuração: status
  - E "sair", solto no fim, fora dos grupos.
- SELEÇÃO: navegação por setas, com o item selecionado destacado por um marcador (❯) e cor. Itens indisponíveis aparecem apagados e não podem ser escolhidos.
- BUSCA: basta começar a digitar que o menu filtra. A busca casa com o nome, a descrição e palavras-chave do item e do grupo (ex.: "infra deploy", "loop"). Mostre um estado da tela com a busca ativa e poucos resultados.
- SUBMENU: mesmo layout, com uma trilha no topo ("Menu principal › Dados") e Esc para voltar. Nos itens de migração aparece uma etiqueta à direita: "✔ executado" em verde ou "pendente: produção" em amarelo.
- ITENS DE DESTAQUE: o item "loops" pode mostrar ao lado um resumo vivo, do tipo "▶ 1 executando · ⚑ 1 aguardando", para quem abrir a ferramenta já ver que tem um processo rodando.
- RODAPÉ: os atalhos (↑↓ navegar · enter abrir · digite para buscar · esc voltar · q sair).

Restrições: precisa caber em 100 colunas e se adaptar a 80 (o logo pode encolher ou virar uma linha só). Use a mesma linguagem visual das outras telas da ferramenta (painel do grafo e deploy): verde ok, ciano em execução/destaque, amarelo aviso, vermelho erro, magenta aguardando, cinza secundário. Mostre os mockups com dados de exemplo e, se puder, o esqueleto dos componentes Ink (Cabecalho, Menu, Grupo, Item, Busca, Rodape).
