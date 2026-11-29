Crie em `tools/cli` o **aikit CLI**, uma ferramenta interna de desenvolvimento para terminal, com
Node 22+, TypeScript e React + Ink. Tudo em português. Leia `tools/FORMATO.md`: é o contrato que o
projeto segue (os dados ficam em `<repo>/.aikit/`).

Neste passo, a base: `bin/aikit.js`, utilitários (formatos de tempo e custo, JSON com gravação
atômica, processos, git), leitura do `.aikit/config.json` e comandos sem tela (`init`, `status`,
`--help`). Sem argumentos, abre a interface.
