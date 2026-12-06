-- Extensões e índices usados pelas queries da API.
-- Idempotente: pode ser executado mais de uma vez.
-- Aplicar com: psql "$DATABASE_URL" -f db/setup.sql
-- ATENÇÃO: ainda não foi validado contra o banco real (ver REVIEW.md, item 10).

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Busca por raio (ST_DWithin / ST_Distance em getByCoordinates).
-- A expressão precisa ser idêntica à usada na query.
CREATE INDEX IF NOT EXISTS postos_via_api_geog_idx
  ON postos_combustivel.postos_via_api
  USING GIST ((ST_MakePoint(longitude, latitude)::geography));

-- Filtros de GET /api/lpc (município, UF, CNPJ).
CREATE INDEX IF NOT EXISTS postos_via_api_cnpj_idx
  ON postos_combustivel.postos_via_api (cnpj);
CREATE INDEX IF NOT EXISTS postos_via_api_municipio_uf_idx
  ON postos_combustivel.postos_via_api (municipio, uf);

-- Autocomplete de cidade (ILIKE '%termo%').
CREATE INDEX IF NOT EXISTS postos_via_api_municipio_trgm_idx
  ON postos_combustivel.postos_via_api
  USING GIN (municipio gin_trgm_ops);

-- LATERAL do preço mais recente por produto:
-- WHERE cnpj = p.cnpj ORDER BY produto, data_coleta DESC
CREATE INDEX IF NOT EXISTS precos_lpc_cnpj_produto_data_idx
  ON postos_combustivel.precos_lpc (cnpj, produto, data_coleta DESC);

-- GeoJSON (tabela postos): filtros por município/UF e bounding box.
CREATE INDEX IF NOT EXISTS postos_municipio_idx
  ON postos_combustivel.postos (municipio);
CREATE INDEX IF NOT EXISTS postos_uf_idx
  ON postos_combustivel.postos (uf);
CREATE INDEX IF NOT EXISTS postos_geom_idx
  ON postos_combustivel.postos USING GIST (wkb_geometry);
CREATE INDEX IF NOT EXISTS postos_lng_lat_idx
  ON postos_combustivel.postos (geo_longitude, geo_latitude);
