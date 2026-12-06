# Review do backend

## O que já funciona

- **Arquitetura clara:** rotas → controllers → queries, com o `app` exportado separado do `listen`. Isso torna a API testável.
- **Modelo de dados:** o schema Drizzle reflete bem as fontes da ANP. CNPJ e CEP ficam como texto, `preco_revenda` guarda o valor cru, e `postos_via_api` usa `codigo_simp` como PK.
- **Consulta de preços:** o `LEFT JOIN LATERAL ... DISTINCT ON (produto) ORDER BY data_coleta DESC` pega o preço mais recente por produto. O `LEFT JOIN` mantém os postos sem LPC.
- **Busca por raio:** `ST_DWithin` e `ST_Distance` com `geography` dão distâncias em metros, ordenadas.
- **Parâmetros seguros:** os filtros usam o template `sql` do Drizzle (bind), sem risco de SQL injection.
- **Busca por município:** `unaccent` e `UPPER` toleram acento e caixa.
- **`groupData`:** agrupa por CNPJ e produz os filtros (bairros e bandeiras) numa passada só. Está coberto por testes.
- **Autocomplete:** `/cidades` tem limite e tamanho mínimo.
- **Scripts de carga:** paginam a API de revendedores da ANP.

## O que melhorar (do mais grave ao menos)

1. ~~**Typo em `lpcController.getAll`**~~ (`postosCnpj`): já corrigido. O `cidadeCnpj` calculado continua sem uso.
2. **`getPostosByCoordinates` não responde sem `lat`/`lng`:** o `return;` vazio deixa a requisição pendurada. Deveria devolver 400. Os parâmetros também chegam como string e sem validação numérica.
3. **Rota `/municipios` inalcançável:** `/:id` está registrada antes. Basta inverter a ordem.
4. **`db/queries.ts`:** usa `eq` sem importar. `getCityInfoByCnpj` quebra se for chamada. Os parâmetros (`cnpj`, `whereClause`, `dados`) não têm tipo, então `tsc --noEmit` falha.
5. **Consulta de cidade em `getAll`:** é executada mesmo sem `municipio`/`uf`, com `unaccent(undefined)` e `eq(uf, undefined)`. O `fullJoin` deveria ser `innerJoin`, ou `where` direto. Ela duplica `getCityCoordinates`, que já existe em `queries.ts`.
6. **`/geojson` com 'SAO PAULO' fixo:** não serve para "todos os postos do Brasil". Falta filtro (município, UF ou bbox), e com resultado vazio o `json_agg` devolve `null`. Para o mapa, vale servir por bounding box ou agrupar (clusters/tiles).
7. **Filtro `produto` sozinho passa na validação de "sem filtro":** isso devolve o país inteiro, sem limite nem paginação.
8. **Tratamento de erro inconsistente:** `catch` devolve 400 com `{ message: err }`, e um `Error` serializa como `{}`. Erros internos deveriam ser 500, com um middleware de erro único. Há `console.log` de debug espalhado.
9. **Preço como texto com vírgula (`"7,29"`):** o frontend precisa converter. O ideal é uma coluna numérica (a `precoRevendaNum` está comentada no schema) ou conversão na query.
10. **Índices e extensões não estão versionados:** não há migrations nem SQL de criação. Faltam índices GIST em `postos_via_api(lat, lng)`, índices em `precos_lpc(cnpj, produto, data_coleta)` e `postos_via_api(municipio, uf, cnpj)`. Sem eles o `LATERAL` faz varredura completa.
11. **Duas tabelas de postos** (`postos` e `postos_via_api`) usadas por endpoints diferentes (`/api/postos` e `/api/lpc/teste` usam `postos`; as demais usam `postos_via_api`). Convém consolidar.
12. **Organização:** código comentado em grande volume nos controllers, rota `/teste` e `getByFilter` placeholder, scripts de carga soltos em `src/` (`teste.ts`, `testando.ts`, `data.ts`) com dados hardcoded, e `import` não usado de `getMunicipios` em `postosController`. `README.md` vazio e sem `.env.example`.
13. **Configuração:** `tsconfig` com `module: commonjs` num pacote `"type": "module"`. `index.ts` não importa `dotenv` (funciona só porque `db/index.ts` o importa). O `PORT` deveria ter fallback tipado.

## Testes adicionados

`npm test` (Vitest + Supertest, sem banco real; o banco é mockado):

- `tests/groupData.test.ts`: agrupamento, posto sem preço, CNPJ nulo e filtros únicos.
- `tests/api.test.ts`: todas as rotas. Os bugs 2 e 3 e a limitação do GeoJSON fixo (item 6) estão marcados com `it.fails`. O teste passa hoje porque o bug existe. Quando você corrigir, o Vitest vai acusar falha e é só remover o `.fails`.
