# ANP Postos — backend

API que transforma os dados abertos da ANP (cadastro de revendedores, camada geoespacial, LPC, municípios e estados) em um banco relacional PostgreSQL/PostGIS. Ela alimenta um dashboard com mapa, para consultar praticamente todos os postos do Brasil. O **LPC (Levantamento de Preços de Combustíveis)** cobre só parte dos postos, e os preços aparecem apenas para esses.

> Documentação do projeto: [`spec.md`](spec.md) (objetivo, requisitos e critérios de aceite, com o status de cada um) e [`REVIEW.md`](REVIEW.md) (o que funciona e o que falta melhorar).

## Stack

Node.js, Express 5, TypeScript, Drizzle ORM e PostgreSQL com as extensões **PostGIS** e **unaccent**.

## Como rodar

```bash
npm install
psql "$DATABASE_URL" -f db/setup.sql   # extensões e índices (ver REVIEW.md, item 10)
cp .env.example .env   # preencha DATABASE_URL
npm run dev            # http://localhost:8001
```

Variáveis de ambiente:

| Variável | Descrição | Padrão |
|---|---|---|
| `DATABASE_URL` | string de conexão do Postgres | — |
| `PORT` | porta do servidor | `8001` |

## Testes

```bash
npm test          # roda uma vez
npm run test:watch
```

Usam Vitest + Supertest com o banco mockado, então não precisam de Postgres. Testes marcados com `it.fails` documentam bugs conhecidos do `REVIEW.md`. Remova o `.fails` quando o bug for corrigido.

## Endpoints

| Método e rota | Descrição |
|---|---|
| `GET /api/lpc?municipio&uf&cnpj&produto` | postos com preços LPC mais recentes por produto (`preco` cru e `precoNumero`), coordenadas da cidade e filtros (bairros e bandeiras). Exige `municipio`, `uf` ou `cnpj` |
| `GET /api/lpc/coordinates?lat&lng` | postos num raio de 5 km, ordenados por distância |
| `GET /api/lpc/municipios` | municípios com preços LPC |
| `GET /api/lpc/:cnpj` | preços LPC de um CNPJ |
| `GET /api/postos` | lista de postos do cadastro geoespacial (limitada) |
| `GET /api/postos/cidades?cidade=` | autocomplete de cidade/UF, a partir de 2 caracteres |
| `GET /api/postos/geojson?municipio&uf&bbox` | postos como `FeatureCollection` de pontos. `bbox=minLng,minLat,maxLng,maxLat`. Exige ao menos um filtro |

O status de cada endpoint e as pendências estão em [`spec.md`](spec.md) e [`REVIEW.md`](REVIEW.md).

## Estrutura

```
src/
  server.ts        app Express (sem listen, para os testes)
  index.ts         sobe o servidor
  routes/          rotas
  controllers/     handlers HTTP
  db/              conexão, schema Drizzle e queries
tests/             testes da API e do groupData
```

Os scripts soltos de carga de dados em `src/` (`testando.ts`, `convert.ts` etc.) não fazem parte da API.

## Convenções

Commits em inglês, curtos e no padrão Conventional Commits. Detalhes em [`CLAUDE.md`](CLAUDE.md).
