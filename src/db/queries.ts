import { and, eq, sql, SQL } from "drizzle-orm";
import { db, mySchema } from ".";
import { estados, municipios, postosApi } from "./schema";

export const getCityInfoByCnpj = async (cnpj: string) => {
  const [cityCoordinates] = await db
    .select({
      municipio: postosApi.municipio,
      uf: postosApi.uf,
    })
    .from(postosApi)
    .where(eq(postosApi.cnpj, cnpj));

  return cityCoordinates;
};

export const getCityCoordinates = async (municipio: string, uf: string) => {
  const [cityCoordinates] = await db
    .select({
      nome: municipios.nome,
      lat: municipios.latitude,
      lng: municipios.longitude,
      uf: estados.uf,
    })
    .from(municipios)
    .innerJoin(estados, eq(municipios.codigoUf, estados.codigoUf))
    .where(
      and(
        sql`UPPER(unaccent(${municipios.nome})) = UPPER(unaccent(${municipio}))`,
        eq(estados.uf, uf),
      ),
    );

  return cityCoordinates;
};

export const getByCoordinates = async (
  lat: number,
  lng: number,
  raioMetros = 5000,
) => {
  // `geom` (fora do schema.ts) é geography em SIRGAS 2000 (4674) e tem índice GIST:
  // o ponto precisa do mesmo SRID. Posto sem `geom` não aparece aqui.
  const ponto = sql`ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4674)::geography`;

  const result = await db.execute(sql`
    SELECT
        p.codigo_simp as "codigoSimp",
        p.cnpj,
        p.razao_social AS "razaoSocial",
        p.distribuidora,
        p.endereco,
        p.municipio AS cidade,
        p.uf,
        p.cep,
        p.bairro,
        p.latitude AS lat,
        p.longitude AS lng,
        pr.produto,
        pr.preco_revenda AS preco,
        pr.data_coleta AS "dataColeta",
        ST_Distance(p.geom, ${ponto}) AS distancia_metros
      FROM postos_combustivel.postos_via_api p
        LEFT JOIN LATERAL (
            SELECT DISTINCT ON (produto) produto, preco_revenda, data_coleta
            FROM postos_combustivel.precos_lpc
            WHERE cnpj = p.cnpj
            ORDER BY produto, data_coleta DESC
        ) pr ON true
     WHERE ST_DWithin(p.geom, ${ponto}, ${raioMetros})
    ORDER BY distancia_metros ASC`);

  return result;
};

export const getPostosEPrecos = async (whereClause: SQL) => {
  const result = await db.execute(sql`
      SELECT 
        p.codigo_simp as "codigoSimp",
        p.cnpj,
        p.razao_social AS "razaoSocial",
        p.distribuidora,
        p.endereco,
        p.municipio AS cidade,
        p.cep,
        p.uf,
        p.bairro,
        p.latitude AS lat,
        p.longitude AS lng,
        pr.produto,
        pr.preco_revenda AS preco,
        pr.data_coleta AS "dataColeta"
      FROM postos_combustivel.postos_via_api p
      LEFT JOIN LATERAL (
        SELECT DISTINCT ON (produto) produto, preco_revenda, data_coleta
        FROM postos_combustivel.precos_lpc
        WHERE cnpj = p.cnpj
        ORDER BY produto, data_coleta DESC
      ) pr ON true
      ${whereClause}
    `);

  return result;
};

type PostoInfo = {
  codigoSimp: string;
  cnpj: string | null;
  razaoSocial: string | null;
  distribuidora: string | null;
  endereco: string | null;
  cidade: string | null;
  cep: string | null;
  uf: string | null;
  bairro: string | null;
  lat: number | null;
  lng: number | null;
  produto: string | null;
  preco: string | null;
  dataColeta: string | null;
  // só na busca por raio
  distancia_metros?: number | null;
};

// "7,29" -> 7.29. Devolve null para valores vazios ou inválidos.
export const parsePreco = (preco: string | null | undefined): number | null => {
  if (!preco) return null;
  const n = Number(String(preco).replace(/[R$\s]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
};

export const groupData = async (dados: unknown[] | undefined | null) => {
  const rows = (dados ?? []) as Array<PostoInfo>;

  const setBairros = new Set<string>();
  const setBandeiras = new Set<string>();

  const accPostos: Record<
    string,
    {
      codigoSimp: string;
      cnpj: string;
      uf: string | null;
      razaoSocial: string | null;
      distribuidora: string | null;
      endereco: string | null;
      cidade: string | null;
      cep: string | null;
      bairro: string | null;
      lat: number | null;
      lng: number | null;
      distancia?: number;
      precos: {
        produto: string;
        preco: string | null;
        precoNumero: number | null;
        dataColeta: string | null;
      }[];
    }
  > = {};

  // Sets para coletar os filtros únicos durante a iteração
  for (const row of rows) {
    // Guarda contra CNPJ nulo — não dá pra usar como chave de agrupamento
    if (!row.cnpj) continue;

    // Popula os Sets de filtros (ignorando nulos/vazios)
    if (row.bairro) setBairros.add(row.bairro);
    if (row.distribuidora) setBandeiras.add(row.distribuidora);

    const key = row.cnpj;

    // Inicializa o posto no acumulador caso ainda não exista
    if (!accPostos[key]) {
      accPostos[key] = {
        codigoSimp: row.codigoSimp,
        cnpj: row.cnpj,
        uf: row.uf,
        razaoSocial: row.razaoSocial,
        distribuidora: row.distribuidora,
        endereco: row.endereco,
        cidade: row.cidade,
        cep: row.cep,
        bairro: row.bairro,
        lat: row.lat,
        lng: row.lng,
        precos: [],
      };
      if (row.distancia_metros != null) {
        accPostos[key].distancia = Math.round(row.distancia_metros);
      }
    }

    //Adiciona o preço — já vem deduplicado por produto (mais recente) direto do SQL,
    // então não precisa mais checar "produtoJaExiste" aqui.
    if (row.produto) {
      accPostos[key].precos.push({
        produto: row.produto,
        preco: row.preco,
        precoNumero: parsePreco(row.preco),
        dataColeta: row.dataColeta,
      });
    }
  }

  return { accPostos, setBairros, setBandeiras };
};
