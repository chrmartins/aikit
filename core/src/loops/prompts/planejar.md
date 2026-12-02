Você vai planejar um **loop automático de desenvolvimento** chamado `{{NOME}}`.

Não altere nenhum arquivo: apenas leia e analise o repositório.

Um loop entrega um objetivo em etapas, **uma spec por etapa**, sem participação
humana: em cada iteração um agente propõe a spec da etapa (proposta e lista de
tarefas), implementa, o aikit verifica (build, lint, tipos, testes), o agente
corrige o que quebrar, a spec é arquivada e o aikit commita. Cada sessão começa
com contexto limpo, então cada etapa precisa fazer sentido sozinha e caber numa
entrega de tamanho razoável (até umas 30 tarefas pequenas).

Objetivo do loop, escrito pelo usuário:

{{OBJETIVO}}

Faça assim:

1. Leia o `README.md` da raiz e dos módulos envolvidos (e o `AGENTS.md`, o
   `CLAUDE.md` ou o `.github/copilot-instructions.md`, se existirem) e a
   estrutura das pastas que o objetivo toca. Se o projeto não tiver nada disso
   (comum em projetos antigos), descubra pelo código: arquivos de build e de
   dependências, pontos de entrada, estrutura das pastas e testes existentes;
   e registre em `regras` o que encontrou: onde fica cada coisa, os padrões a
   seguir e os padrões antigos que não devem ser copiados.
2. Descubra o ponto de partida: o que já existe, o que falta, o que serve de
   referência.
3. Divida o objetivo em **fases** (2 a 5) e **etapas** (em geral 3 a 20), em ordem
   de dependência: fundamentos primeiro, acabamento por último.
4. Descubra os comandos que provam que o código continua certo (build, lint,
   checagem de tipos, testes unitários, funcionais e integrados) e a pasta de
   onde cada um roda. Prefira os scripts
   que o próprio projeto já usa. Se o projeto ainda não tem nenhum, deixe a lista
   vazia.{{REPOSITORIOS}}

{{ESTEIRA}}

Responda com:
- `titulo`: nome curto do loop, em português;
- `regras`: regras específicas deste loop, em markdown (arquitetura, referências,
  convenções, pacotes permitidos, o que não tocar);
- `foraDoEscopo`: o que fica fora de todas as etapas, em markdown;
- `fases`: cada uma com `nome` e `etapas`; cada etapa com `titulo` (curto),
  `assunto` (2 a 4 palavras em kebab-case, sem acentos) e `descricao` (2 a 5
  linhas: o que a etapa entrega, referências e limites);
- `escopo`: as pastas que o loop pode alterar e commitar, relativas à raiz
  (lista vazia = o repositório inteiro);
- `prefixoCommit`: prefixo dos commits de entrega (ex.: `feat(mobile)`);
- `verificacoes`: lista com `rotulo`, `comando` (completo, sem `cd`) e `pasta`
  (relativa à raiz); ou, para usar a esteira de testes, `rotulo`, `comando`
  vazio e `esteira` (lista com `unitario`, `funcional` e/ou `integrado`).
