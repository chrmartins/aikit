# Corrigir o período de cobrança

Os testes de `test/periodo.test.ts` estão falhando. Um período de cobrança conta o
primeiro **e** o último dia, e o último dia do mês precisa estar certo para qualquer mês,
inclusive fevereiro em ano bissexto.

Corrija `src/periodo.ts` (as duas funções têm erro) sem mudar as assinaturas, e acrescente
testes para fevereiro (bissexto e não bissexto) e para um período de um dia só.

- [ ] Achar e corrigir os erros de `diasDoPeriodo` e `ultimoDiaDoMes`
- [ ] Testes para fevereiro de 2024 e de 2026 e para um período de um dia
