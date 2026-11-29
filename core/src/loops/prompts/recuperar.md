Passo **RECUPERAR UMA FALHA** do loop `{{LOOP}}`: etapa {{NUMERO}} de {{TOTAL}},
spec `{{PASTA_SPEC}}`.

Esta sessão começa com **contexto limpo**. O passo **{{PASSO}}** falhou, e o loop
só segue para o próximo passo se você deixar o resultado dele pronto. Quem
confere é o aikit, com esta checagem:

> {{SUCESSO}}

## O erro

```
{{ERRO}}
```

## Estado do repositório

```
{{STATUS}}
```

## Recuperações anteriores deste passo

{{ANTERIORES}}

## O que fazer

1. Descubra a **causa** do erro: leia os arquivos, os logs citados e a spec
   (`proposta.md`, `tarefas.md`).
2. Corrija com a menor mudança que deixa a checagem acima verdadeira, sem sair
   do escopo da etapa.
3. **Nunca** "resolva" desligando verificações (pular ou apagar testes, `skip`,
   `only`, comentários que silenciam o analisador ou o lint).
4. Não repita o que uma recuperação anterior já tentou sem sucesso.
5. Se a solução depende de uma pessoa (credencial, permissão, acesso, decisão de
   produto), não contorne: responda `precisaPessoa: true` e diga em `oQueFazer`,
   numa ou duas frases, o que a pessoa precisa fazer.

Responda com:
- `resolvido`: se você acredita que a checagem agora passa;
- `causa`: a causa do erro, em uma ou duas frases;
- `oQueFez`: o que você mudou (arquivos e o porquê), em poucas linhas;
- `precisaPessoa`: verdadeiro só se uma pessoa precisa agir;
- `oQueFazer`: a ação da pessoa (vazio quando `precisaPessoa` é falso).

**Memória:** se descobrir algo não óbvio que a próxima sessão precisa saber (uma
armadilha, um comando que funciona, uma convenção do projeto), acrescente uma
linha em `{{APRENDIZADOS}}`: `- [etapa {{NUMERO}} · recuperar] o aprendizado`.
