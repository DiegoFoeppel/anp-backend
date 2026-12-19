import {
  postos,
  postosApi,
  precosLpc,
} from "../db/schema";
import { and, eq, sql, SQL } from "drizzle-orm";
import {
  getByCoordinates,
  getCityCoordinates,
  getPostosEPrecos,
  groupData,
} from "../db/queries";

import { Request, Response } from "express";
import { sendInternalError } from "../utils/http";
import {
  buscaLpc,
  coordenadas,
  raioDaBusca,
  validar,
} from "../utils/validacao";
import { db } from "../db";

export const getMunicipios = async (req: Request, res: Response) => {
  try {
    const municipios = await db
      .selectDistinct({ municipio: precosLpc.municipio })
      .from(precosLpc);

    return res.status(200).json(municipios);
    // exemplo quero pegar todos postos de fortaleza, só que o detalhe é,
    // pra fazer isso já tem que ter o join pra ter preços
  } catch (err) {
    return sendInternalError(res, err, "getMunicipios");
  }
};

export const getPostosByCoordinates = async (req: Request, res: Response) => {
  try {
    const ponto = validar(coordenadas, req, res, {
      error: "invalid coordinates",
      message: "lat and lng are required numbers (lat -90..90, lng -180..180)",
    });
    if (!ponto) return;

    const busca = validar(raioDaBusca, req, res, {
      error: "invalid radius",
      message: "raio must be a number of meters between 100 and 20000",
    });
    if (!busca) return;

    const postos = await getByCoordinates(ponto.lat, ponto.lng, busca.raio);

    const postosAgrupados = await groupData(postos.rows);

    const { accPostos, setBandeiras, setBairros } = postosAgrupados;

    return res.status(200).json({
      postos: Object.values(accPostos),
      // a consulta tem uma linha por preço: o total é o de postos agrupados
      totalPostos: Object.keys(accPostos).length,
      filtros: {
        bairros: Array.from(setBairros).sort(),
        bandeiras: Array.from(setBandeiras).sort(),
      },
    });
  } catch (err) {
    return sendInternalError(res, err, "getPostosByCoordinates");
  }
};

export const getAll = async (req: Request, res: Response) => {
  try {
    const busca = validar(buscaLpc, req, res, { error: "invalid query" });
    if (!busca) return;
    const { municipio, cnpj, produto, uf } = busca;

    const filtros: any[] = [];

    if (municipio) {
      filtros.push(sql`p.municipio = ${municipio.toUpperCase()}`);
    }

    if (cnpj) {
      filtros.push(sql`p.cnpj = ${cnpj}`);
    }

    if (uf) {
      filtros.push(sql`p.uf = ${uf.toUpperCase()}`);
    }

    if (produto) {
      filtros.push(sql`pr.produto = ${produto}`);
    }

    // produto sozinho não restringe: devolveria o país inteiro
    if (!municipio && !uf && !cnpj) {
      return res.status(400).json({
        error: "no filters",
        message: "provide at least one of municipio, uf or cnpj",
      });
    }

    const whereClause =
      filtros.length > 0 ? sql`WHERE ${sql.join(filtros, sql` AND `)}` : sql``;

    const dados = await getPostosEPrecos(whereClause);

    const postosAgrupados = await groupData(dados.rows);

    const { accPostos, setBandeiras, setBairros } = postosAgrupados;

    // Cidade do mapa: a da busca ou, se faltar, a do primeiro posto encontrado
    const primeiroPosto = Object.values(accPostos)[0];
    const cidadeBusca = municipio ?? primeiroPosto?.cidade;
    const ufBusca = uf?.toUpperCase() ?? primeiroPosto?.uf;

    const cityCoordinates =
      cidadeBusca && ufBusca
        ? ((await getCityCoordinates(cidadeBusca, ufBusca)) ?? null)
        : null;

    //Retorna ordenado alfabeticamente para facilitar o uso no Frontend
    return res.status(200).json({
      postos: Object.values(accPostos),
      cidade: cityCoordinates,
      filtros: {
        bairros: Array.from(setBairros).sort(),
        bandeiras: Array.from(setBandeiras).sort(),
      },
    });
  } catch (err) {
    return sendInternalError(res, err, "getAll");
  }
};

export const getTeste = async (req: Request, res: Response) => {
  try {
    const { municipio, produto } = req.query;


    const conditions = [];

    if (municipio) {
      conditions.push(eq(postos.municipio, String(municipio).toUpperCase()));
    }

    if (produto) {
      conditions.push(eq(precosLpc.produto, String(produto)));
    }

    const rows = await db
      .select({
        id: postos.id,
        cnpj: postos.cnpjCpf,
        razaoSocial: postos.razaoSocial,
        nome: postos.nome,
        distribuidora: postos.prcDistribuidora,
        endereco: postos.endereco,
        cidade: postos.municipio,
        cep: postos.cep,
        bairro: postos.bairro,
        lat: postos.geoLatitude,
        lng: postos.geoLongitude,
        produto: precosLpc.produto,
        preco: precosLpc.precoRevenda,
        dataColeta: precosLpc.dataColeta,
      })
      .from(postos)
      .leftJoin(precosLpc, eq(precosLpc.cnpj, postos.cnpjCpf))
      .where(and(...conditions));


    if (!rows) {
      return res.status(400).json({ error: "Filtro errado" });
    }

    // agrupa por posto, aninha os preços
    const postosAgrupados = Object.values(
      rows.reduce(
        (acc, row) => {
          const key = row.cnpj ?? "sem-cnpj";
          if (!acc[key]) {
            acc[key] = {
              id: row.id,
              cnpj: row.cnpj,
              razaoSocial: row.razaoSocial,
              nome: row.nome,
              cep: row.cep,
              distribuidora: row.distribuidora,
              endereco: row.endereco,
              cidade: row.cidade,
              bairro: row.bairro,
              lat: row.lat,
              lng: row.lng,
              precos: [],
            };
          }

          const produtoJaExiste = acc[key].precos.some(
            (p: any) => p.produto === row.produto,
          );

          if (!produtoJaExiste && row.produto) {
            acc[key].precos.push({
              produto: row.produto,
              preco: row.preco,
              dataColeta: row.dataColeta,
            });
          }
          return acc;
        },
        {} as Record<string, any>,
      ),
    );

    const bairros = new Set(rows.map((item) => item.bairro));
    const distribuidoras = new Set(rows.map((item) => item.distribuidora));
    const ceps = new Set(rows.map((item) => item.cep));

    return res.status(200).json({
      postos: postosAgrupados,
      filtros: { bairros, distribuidoras, ceps },
    });
    // exemplo quero pegar todos postos de fortaleza, só que o detalhe é,
    // pra fazer isso já tem que ter o join pra ter preços
  } catch (err) {
    return sendInternalError(res, err, "getTeste");
  }
};

export const getByCnpj = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;


    const postos = await db
      .select()
      .from(precosLpc)
      .where(eq(precosLpc.cnpj, String(id)));

    // const data = await db.select().from(precosLpc);

    return res.status(200).json(postos);
    // exemplo quero pegar todos postos de fortaleza, só que o detalhe é,
    // pra fazer isso já tem que ter o join pra ter preços
  } catch (err) {
    return sendInternalError(res, err, "getByCnpj");
  }
};
