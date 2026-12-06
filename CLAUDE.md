# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

- `npm run dev` — runs `tsx watch src/index.ts` (listens on `PORT`, default 8001).
- `npm test` — Vitest + Supertest with the DB mocked (no Postgres needed). Single test: `npx vitest run tests/api.test.ts -t "name"`. Tests marked `it.fails` document known bugs; remove `.fails` once the bug is fixed.
- No build or lint setup. Type-check manually with `npx tsc --noEmit`.
- `spec.md` holds the product spec and `REVIEW.md` the code review.
- Scripts in `src/` (`testando.ts`, `teste.ts`, `data.ts`, `convert.ts`) are one-off data scripts run with `npx tsx src/<file>.ts`. They are not part of the server.

## Environment

`.env` needs `DATABASE_URL` (Postgres) and optionally `PORT`. `src/db/index.ts` loads it via `dotenv/config`.

## Architecture

Express 5 + Drizzle ORM (`drizzle-orm/node-postgres`) API over Brazilian ANP fuel-station data. The project is ESM (`"type": "module"`) but `tsconfig.json` uses `module: commonjs`. Imports in the code are extensionless, with an occasional `.js` suffix.

- `src/index.ts` starts the server. `src/server.ts` builds the app and mounts `/api/postos` and `/api/lpc`.
- Layers: `routes/` → `controllers/` → `db/queries.ts`. Controllers also run inline Drizzle or raw `sql` queries. Large blocks of old code are commented out in the controllers and routes.
- The database uses Postgres schema `postos_combustivel`, defined in `db/schema.ts`. It requires the **PostGIS** and **unaccent** extensions, and queries use `ST_Distance`/`ST_MakePoint` and `unaccent()`. Main tables:
  - `postos_via_api`: stations from the ANP revendedores API, keyed by `codigo_simp`. This is the main station table.
  - `posto_produtos`: products per station, linked by `codigo_simp`.
  - `precos_lpc`: weekly price survey (LPC). It has no PK. `preco_revenda` is stored as text with a decimal comma, such as `"7,29"`.
  - `postos`: the GeoMapsANP geospatial layer, with a PostGIS `wkb_geometry`.
  - `revendedores`: legacy cadastral data.
  - `estados` and `municipios`: lookup tables with coordinates.
- Join logic: LPC prices join to stations by `cnpj`. CNPJ, CEP, and similar fields are intentionally `text`/`char` so leading zeros survive, so keep them as strings.
- `src/testando.ts` pages through `https://revendedoresapi.anp.gov.br/v1/combustivel` to pull stations. `data.ts` and `teste.ts` insert hardcoded API payloads into `postosApi`. The CSV and JSON files in the repo root (`dados_anp_limpo.csv`, `sumiram.json`, `teste.json`) are data-cleaning artifacts.

## Known rough edges

- `routes/lpcRouter.ts` registers `/:id` before `/municipios`, so `/municipios` is unreachable.
- `db/queries.ts` uses `eq` without importing it, and some parameters are untyped, so `tsc --noEmit` will report errors. `tsx` doesn't type-check, so it still runs.
- Code comments and identifiers are mostly in Portuguese.

## Git workflow

- Write commit messages in English, following Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `refactor:`, `chore:`), with an optional scope such as `fix(lpc): ...`.
- Keep commits small and focused: one logical change per commit, never one big commit. Split unrelated changes (code, tests, docs, config) into separate commits and stage only the files for that change.
- Use a short imperative subject line (about 50 characters or fewer). When the change isn't obvious, add a body that says what changed and why.
- Run `npm test` before every commit. If tests fail, don't commit: show the failing test and where the error is (file and line), then fix it or report it to the user.
- Don't commit `.env`, data dumps (`*.csv`, `*.json` in the repo root), or scratch scripts unless asked.
- Only commit or push when the user asks.
