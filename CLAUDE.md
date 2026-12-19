# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Validação

Os parâmetros das rotas usadas pelo front passam pelos schemas Zod de `src/utils/validacao.ts`.

## Compressão

`src/utils/compressao.ts` comprime com gzip as respostas de `res.json` acima de 1 KB.

## Commands

- `npm run dev` — runs `tsx watch src/index.ts` (listens on `PORT`, default 8001).
- `npm test` — Vitest + Supertest with the DB mocked (no Postgres needed). Single test: `npx vitest run tests/api.test.ts -t "name"`. Tests marked `it.fails` document known bugs; remove `.fails` once the bug is fixed.
- No build or lint setup. Type-check manually with `npx tsc --noEmit`.
- `npm run importar:lpc -- "file.xlsx"` loads the weekly ANP price file into `precos_lpc` (`--simular` for a dry run). Code in `src/import/`; it uses `pg` directly because the table differs from `db/schema.ts`.
- `spec.md` holds the product spec and `REVIEW.md` the code review.
- Scripts in `src/` (`testando.ts`, `teste.ts`, `data.ts`, `convert.ts`) are one-off data scripts run with `npx tsx src/<file>.ts`. They are not part of the server.

## Environment

`.env` needs `DATABASE_URL` (Postgres) and optionally `PORT`. `src/db/index.ts` loads it via `dotenv/config`.

## Architecture

Express 5 + Drizzle ORM (`drizzle-orm/node-postgres`) API over Brazilian ANP fuel-station data. The project is ESM (`"type": "module"`, tsconfig `module: esnext` with bundler resolution). Imports are extensionless.

- `src/index.ts` starts the server. `src/server.ts` builds the app and mounts `/api/postos` and `/api/lpc`.
- Layers: `routes/` → `controllers/` → `db/queries.ts`. Controllers also run inline Drizzle or raw `sql` queries. Large blocks of old code are commented out in the controllers and routes.
- The database uses Postgres schema `postos_combustivel`, defined in `db/schema.ts`. It requires the **PostGIS** and **unaccent** extensions, and queries use `ST_Distance`/`ST_MakePoint` and `unaccent()`. Main tables:
  - `postos_via_api`: stations from the ANP revendedores API, keyed by `codigo_simp`. This is the main station table.
  - `posto_produtos`: products per station, linked by `codigo_simp`.
  - `precos_lpc`: weekly price survey (LPC). It has no PK. In the real database `preco_revenda` is `double precision` and there is an extra `preco_revenda_num` column.
  - `postos`: the GeoMapsANP geospatial layer, with a PostGIS `wkb_geometry`.
  - `revendedores`: legacy cadastral data.
  - `estados` and `municipios`: lookup tables with coordinates.
- Join logic: LPC prices join to stations by `cnpj`. CNPJ, CEP, and similar fields are intentionally `text`/`char` so leading zeros survive, so keep them as strings.
- `src/testando.ts` pages through `https://revendedoresapi.anp.gov.br/v1/combustivel` to pull stations. `data.ts` and `teste.ts` insert hardcoded API payloads into `postosApi`. The CSV and JSON files in the repo root (`dados_anp_limpo.csv`, `sumiram.json`, `teste.json`) are data-cleaning artifacts.

## Known rough edges

See `REVIEW.md` for the current list of pending improvements. It is updated as items are fixed, and `spec.md` tracks the acceptance criteria. Code comments and identifiers are mostly in Portuguese.

## Git workflow

- Write commit messages in English, following Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`), with an optional scope such as `fix(lpc): ...`.
- **Never commit right after implementing.** Finish the phase, run the tests of both projects (`anp-backend` and `anp-project`) to check nothing broke, then stop and wait for the user to try it. Commit only after they say so: they usually want adjustments first, and committing early means rewriting history.
- Group commits by related change (e.g. several UI tweaks together). Don't split every tiny edit, such as an icon swap, and don't pack many unrelated features into one commit.
- Use a short imperative subject line (about 50 characters or fewer). When the change isn't obvious, add a body that says what changed and why.
- If tests fail, show the failing test and where the error is (file and line), then fix it or report it.
- Don't commit `.env`, data dumps (`*.csv`, `*.json` in the repo root), or scratch scripts unless asked.
- Only push when the user asks.
