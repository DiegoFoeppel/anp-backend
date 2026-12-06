import { Request, Response } from "express";
import { postos, postosApi } from "../db/schema";
import { db } from "../db";
import { eq, getColumns, ilike, sql } from "drizzle-orm";
import { getMunicipios } from "./lpcController";

const { ogcFid, wkbGeometry, ...rest } = getColumns(postos);

export const getAll = async (req: Request, res: Response) => {
  try {
    const data = await db
      .select({ ...rest })
      .from(postos)
      .limit(20);

    return res.status(200).json({ postos: data });
    // exemplo quero pegar todos postos de fortaleza, só que o detalhe é,
    // pra fazer isso já tem que ter o join pra ter preços
  } catch (err) {
    return res.status(400).json({ message: err });
  }
};

export const getCitiesAndStates = async (req: Request, res: Response) => {
  try {
    const { cidade } = req.query;

    if (!cidade || String(cidade).length < 2) {
      return res.json([]);
    }

    const data = await db
      .selectDistinct({ municipio: postosApi.municipio, uf: postosApi.uf })
      .from(postosApi)
      .where(ilike(postosApi.municipio, `%${cidade}%`))
      .orderBy(postosApi.municipio)
      .limit(20);

    return res.status(200).json({ cidades: data });
    // exemplo quero pegar todos postos de fortaleza, só que o detalhe é,
    // pra fazer isso já tem que ter o join pra ter preços
  } catch (err) {
    return res.status(400).json({ message: err });
  }
};

export const getAllGeojson = async (req: Request, res: Response) => {
  try {
    const { municipio, uf, bbox } = req.query;

    // Sempre ignora postos sem coordenada: não dá pra desenhar no mapa
    const filtros = [
      sql`p.geo_latitude IS NOT NULL`,
      sql`p.geo_longitude IS NOT NULL`,
    ];
    let temFiltro = false;

    if (municipio) {
      filtros.push(sql`p.municipio = ${String(municipio).toUpperCase()}`);
      temFiltro = true;
    }

    if (uf) {
      filtros.push(sql`p.uf = ${String(uf).toUpperCase()}`);
      temFiltro = true;
    }

    if (bbox) {
      // bbox = minLng,minLat,maxLng,maxLat
      const [minLng, minLat, maxLng, maxLat] = String(bbox)
        .split(",")
        .map(Number);
      const valida =
        String(bbox).split(",").length === 4 &&
        [minLng, minLat, maxLng, maxLat].every(Number.isFinite) &&
        minLng <= maxLng &&
        minLat <= maxLat;

      if (!valida) {
        return res.status(400).json({
          error: "invalid bbox",
          message: "bbox must be minLng,minLat,maxLng,maxLat",
        });
      }

      filtros.push(
        sql`p.geo_longitude BETWEEN ${minLng} AND ${maxLng} AND p.geo_latitude BETWEEN ${minLat} AND ${maxLat}`,
      );
      temFiltro = true;
    }

    if (!temFiltro) {
      return res.status(400).json({
        error: "no filters",
        message: "provide municipio, uf or bbox",
      });
    }

    const data = await db.execute(sql`
      SELECT json_build_object(
        'type', 'FeatureCollection',
        'features', COALESCE(json_agg(
          json_build_object(
            'type', 'Feature',
            'geometry', json_build_object(
              'type', 'Point',
              'coordinates', json_build_array(p.geo_longitude, p.geo_latitude)
            ),
            'properties', json_build_object('id', p.id)
          )
        ), '[]'::json)
      ) AS geojson
      FROM postos_combustivel.postos p
      WHERE ${sql.join(filtros, sql` AND `)}
    `);

    return res.status(200).json(data.rows[0].geojson);
  } catch (err) {
    console.error("Erro em getAllGeojson:", err);
    return res.status(500).json({
      error: "Erro interno do servidor",
      details: err instanceof Error ? err.message : String(err),
    });
  }
};
