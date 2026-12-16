# Spec — ANP Postos (backend)

## Objetivo

Usar os dados abertos da ANP sobre combustíveis para exibir os postos do Brasil em um mapa, no estilo dashboard. O usuário deve poder consultar praticamente todos os postos do país.

O **LPC (Levantamento de Preços de Combustíveis)** cobre apenas parte dos postos. Para esses, o dashboard mostra também os preços. Os demais aparecem só com os dados cadastrais e a localização.

O backend transforma as tabelas abertas da ANP (cadastro de revendedores, camada geoespacial, LPC, municípios e estados) em um banco relacional PostgreSQL/PostGIS. Ele expõe esses dados em uma API REST consumida pelo frontend.

## Requisitos funcionais

| # | Requisito | Endpoint atual |
|---|-----------|----------------|
| RF1 | Buscar postos com preços por município, UF, CNPJ e/ou produto, devolvendo os postos agrupados com a lista de preços mais recentes por produto. | `GET /api/lpc` |
| RF2 | Devolver as coordenadas do município buscado, para centralizar o mapa. | `GET /api/lpc` (campo `cidade`) |
| RF3 | Devolver, junto com os postos, os valores únicos de bairros e bandeiras, para os filtros do dashboard. | `GET /api/lpc` e `/coordinates` |
| RF4 | Buscar postos num raio (`raio` em metros, 100 a 20000, padrão 5000) a partir de uma coordenada, ordenados por distância, com preços e `distancia`. | `GET /api/lpc/coordinates?lat&lng&raio` |
| RF5 | Consultar o histórico de preços LPC de um CNPJ. | `GET /api/lpc/:id` |
| RF6 | Listar os municípios que têm preços LPC. | `GET /api/lpc/municipios` |
| RF7 | Autocomplete de cidade e UF a partir de 2 caracteres. | `GET /api/postos/cidades?cidade=` |
| RF8 | Devolver postos como GeoJSON (`FeatureCollection` de pontos) para renderizar no mapa. | `GET /api/postos/geojson` |
| RF9 | Listar postos do cadastro geoespacial (paginado/limitado). | `GET /api/postos` |
| RF10 | Postos sem preço LPC são retornados normalmente, com `precos: []`. | — |
| RF11 | Carga e atualização dos dados: importar a API de revendedores da ANP e o LPC semanal para o banco. | scripts em `src/` |

## Requisitos não funcionais

- **Stack:** Node.js, Express 5, TypeScript, Drizzle ORM, PostgreSQL com PostGIS e unaccent.
- **Integridade dos dados:** CNPJ e CEP são sempre `text`/`char`, para não perder zeros à esquerda.
- **Desempenho:** as consultas geoespaciais devem usar índice GIST. As consultas por município/UF/CNPJ devem usar índices nas colunas filtradas. A resposta típica deve levar menos de 1 s.
- **Segurança:** todos os parâmetros vão como bind (`sql` do Drizzle), sem concatenação de SQL. O CORS é habilitado para o frontend. Credenciais ficam só no `.env`.
- **Contrato de erro:** erros de entrada devolvem 4xx e falhas internas devolvem 5xx, ambos com JSON `{ error, message }`. Nenhuma requisição pode ficar sem resposta.
- **Configuração:** `DATABASE_URL` e `PORT` por variável de ambiente.
- **Testabilidade:** o `app` é exportado sem `listen`. O banco pode ser mockado, e os testes rodam sem Postgres (`npm test`).

## Fora de escopo

- O frontend (mapa e dashboard).
- Autenticação, usuários e favoritos.
- Escrita via API: a API é somente leitura. A carga de dados roda por scripts.
- Previsão de preços, alertas e histórico analítico além do LPC.
- Preços de postos que não estão no LPC. Eles nunca terão preço.
- Cobertura de combustíveis fora dos produtos do LPC.

## Critérios de aceite

1. `GET /api/lpc?municipio=SAO PAULO&uf=SP` devolve 200 com `postos[]` (cada um com `cnpj`, localização e `precos[]`), `cidade` com lat/lng e `filtros.bairros/bandeiras` ordenados.
2. `GET /api/lpc` sem `municipio`, `uf` ou `cnpj` devolve 400. Um filtro por `cnpj` devolve 200.
3. `GET /api/lpc/coordinates?lat&lng` devolve postos ordenados por distância e `totalPostos`. Sem `lat`/`lng`, devolve 400 imediatamente.
4. Cada produto aparece uma vez por posto, com a data de coleta mais recente.
5. Um posto sem LPC aparece com `precos: []`.
6. `GET /api/lpc/municipios` devolve a lista de municípios, e não o resultado de `/:id`.
7. `GET /api/postos/cidades?cidade=a` devolve `[]`. Com 2 ou mais caracteres, devolve `{ cidades: [{ municipio, uf }] }` (máx. 20).
8. `GET /api/postos/geojson` devolve uma `FeatureCollection` válida, com `[lng, lat]`. Aceita filtro de município ou bounding box e devolve `features: []` quando não há resultado.
9. A busca por município ignora acentos e caixa (`unaccent`).
10. `npm test` passa sem banco e sem as variáveis de ambiente.

## Status dos critérios de aceite

Atualizado a cada task concluída. Legenda: ✅ atendido · 🟡 parcial · ⬜ pendente.

| # | Status | Observação |
|---|---|---|
| 1 | ✅ | `GET /api/lpc` com município e UF |
| 2 | ✅ | 400 sem filtro; filtro por `cnpj` corrigido |
| 3 | ✅ | 400 sem `lat`/`lng` ou com valores inválidos |
| 4 | ✅ | `DISTINCT ON (produto)` por data mais recente |
| 5 | ✅ | `LEFT JOIN LATERAL` |
| 6 | ✅ | `/municipios` registrada antes de `/:id` |
| 7 | ✅ | autocomplete |
| 8 | ✅ | filtros `municipio`, `uf` e `bbox`; `features: []` quando vazio |
| 9 | ✅ | `unaccent` e `UPPER` |
| 10 | ✅ | `npm test` roda sem banco |
