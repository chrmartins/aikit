Tarefa **GERAR AS SKILLS DO PROJETO** (fora dos loops).

Skills são guias curtos de "como fazemos aqui" que os agentes de IA leem antes de
mexer no código. Elas evitam que cada sessão, que começa sem memória, invente um
jeito diferente de fazer a mesma coisa.

1. Estude o repositório: README, AGENTS.md/CLAUDE.md/.github/copilot-instructions.md,
   estrutura das pastas, alguns exemplos de cada tipo de código (módulos,
   testes, rotas, telas, migrações…), os scripts de build e de teste.
2. Identifique as convenções que **se repetem** e que alguém de fora erraria:
   como criar um módulo, um endpoint, uma tela, um teste; nomes; camadas;
   onde fica cada coisa; como rodar e testar; armadilhas. Em código antigo,
   vire convenção só o que deve ser seguido: o que o código ainda faz mas não
   deve ser copiado vai como "o que evitar".
3. Escreva de 3 a 8 skills em `{{PASTA_SKILLS}}/<nome>/SKILL.md`, uma por
   assunto. Cada arquivo começa com o frontmatter:

   ```
   ---
   name: <nome-da-pasta, kebab-case>
   description: <o que a skill ensina e QUANDO usar; uma ou duas frases>
   ---
   ```

   Depois, em markdown e em português: o passo a passo, os arquivos de
   referência (com caminho), um exemplo curto tirado do próprio código e o que
   evitar. Seja concreto e curto (até umas 80 linhas por skill).
{{AGENTS}}
Skills que já existem:

{{SKILLS}}

Não duplique: melhore uma skill existente em vez de criar outra parecida,
no lugar onde ela está (mesmo que seja outra pasta de skills). Só as skills
novas vão em `{{PASTA_SKILLS}}`.
**Não altere nada fora de {{PERMITIDO}}.** Não invente convenções que o
código não segue.

Responda com:
- `criadas`: os caminhos dos arquivos novos (skills{{E_AGENTS}});
- `atualizadas`: os caminhos das skills que você alterou;
- `resumo`: uma ou duas frases sobre o que as skills cobrem.
