# Formatar valores em reais

Crie `src/moeda.ts` (TypeScript, rodado direto pelo Node) exportando `formatarMoeda(valor: number): string`, que recebe um número e devolve o
texto em reais no formato brasileiro:

- `1234.5` → `R$ 1.234,50` (milhar com ponto, centavos com vírgula, sempre duas casas)
- `0` → `R$ 0,00`
- `-10` → `-R$ 10,00` (o sinal vem antes do símbolo)
- `0.005` → `R$ 0,01` (arredonda para o centavo mais próximo)
- um valor que não é número finito (`NaN`, `Infinity`, texto) → lança `TypeError`

Não use `Intl.NumberFormat` (o espaço que ele usa varia entre versões do Node).

- [ ] Criar `src/moeda.ts` com `formatarMoeda`
- [ ] Testes em `test/moeda.test.ts` cobrindo todos os casos acima (imports com a extensão `.ts`)
