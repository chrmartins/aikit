A verificação do loop `{{LOOP}}` falhou {{MOMENTO}} (correção {{TENTATIVA}} de {{MAX}}).

Comando que falhou: `{{COMANDO}}` (na pasta `{{PASTA}}`)

Final da saída:

```
{{ERRO}}
```

Encontre a causa e corrija com a menor mudança possível, **sem desligar
verificações**: nada de comentários que silenciam o analisador ou o compilador,
regras desligadas na configuração, testes pulados, afrouxados ou apagados.
{{ORIENTACAO}}

Se a causa estiver fora de {{ESCOPO}} e da spec (no ambiente ou em processos de
outras pessoas), não altere nada: explique a causa na resposta final.

Depois rode de novo o comando que falhou e os demais até todos passarem:

{{VERIFICACOES}}

**Memória:** se descobrir algo não óbvio que a próxima sessão precisa saber (uma
armadilha, um comando que funciona, uma convenção do projeto), acrescente uma
linha em `{{APRENDIZADOS}}`: `- [etapa {{NUMERO}} · corrigir] o aprendizado`.
