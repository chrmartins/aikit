Tarefa **CONSOLIDAR A MEMÓRIA DO PROJETO** (fora dos loops).

Durante os loops, as sessões anotaram aprendizados: armadilhas, comandos,
convenções e decisões que descobriram. Eles estão abaixo. Sua tarefa é
transformar o que vale para o projeto inteiro em **skills** (guias curtos que
os agentes leem antes de mexer no código).

Aprendizados dos loops:

{{APRENDIZADOS}}

Skills que já existem:

{{SKILLS}}

1. Separe o que é geral e duradouro (vale para qualquer trabalho futuro) do que
   foi só daquela etapa. Ignore o que for só daquela etapa.
2. Para cada assunto geral, **atualize a skill existente** que trata dele, no
   lugar onde ela está (mesmo que seja outra pasta de skills), ou,
   se nenhuma tratar, crie uma em `{{PASTA_SKILLS}}/<nome>/SKILL.md`, com o
   frontmatter:

   ```
   ---
   name: <nome-da-pasta, kebab-case>
   description: <o que a skill ensina e QUANDO usar; uma ou duas frases>
   ---
   ```

3. Confira cada aprendizado no código antes de transformá-lo em regra: se o
   código atual não confirma, deixe de fora.

**Não altere nada fora de {{PERMITIDO}}** (os arquivos de aprendizados
continuam como estão). Escreva em português, de forma concreta e curta.

Responda com:
- `criadas`: os caminhos das skills novas;
- `atualizadas`: os caminhos das skills que você alterou;
- `resumo`: uma ou duas frases sobre o que mudou na memória do projeto.
