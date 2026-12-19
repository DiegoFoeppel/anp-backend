import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { chain, dbMock, queriesMock } from "./helpers";

vi.mock("../src/db", () => ({ db: dbMock, mySchema: {} }));
vi.mock("../src/db/queries", async (orig) => ({
  ...(await orig<typeof import("../src/db/queries")>()),
  ...queriesMock,
}));

import app from "../src/server";

const linha = {
  codigoSimp: "1",
  cnpj: "11111111000111",
  razaoSocial: "POSTO A",
  distribuidora: "IPIRANGA",
  endereco: "RUA X",
  cidade: "SAO PAULO",
  cep: "01000000",
  uf: "SP",
  bairro: "CENTRO",
  lat: -23.5,
  lng: -46.6,
  produto: "GASOLINA",
  preco: "6,10",
  dataColeta: "2026-12-01",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("GET /api/lpc (getAll)", () => {
  it("400 quando nenhum filtro é informado", async () => {
    const res = await request(app).get("/api/lpc");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("no filters");
  });

  it("200 com postos agrupados, cidade e filtros para municipio+uf", async () => {
    queriesMock.getPostosEPrecos.mockResolvedValue({ rows: [linha] });
    dbMock.select.mockReturnValue(
      chain([{ nome: "SAO PAULO", lat: -23.5, lng: -46.6, uf: "SP" }]),
    );

    const res = await request(app).get("/api/lpc?municipio=sao paulo&uf=SP");

    expect(res.status).toBe(200);
    expect(res.body.postos).toHaveLength(1);
    expect(res.body.postos[0].precos[0].produto).toBe("GASOLINA");
    expect(res.body.cidade.uf).toBe("SP");
    expect(res.body.filtros).toEqual({
      bairros: ["CENTRO"],
      bandeiras: ["IPIRANGA"],
    });
  });

  it("deriva a cidade do primeiro posto quando só há filtro por cnpj", async () => {
    queriesMock.getPostosEPrecos.mockResolvedValue({ rows: [linha] });
    dbMock.select.mockReturnValue(
      chain([{ nome: "SAO PAULO", lat: -23.5, lng: -46.6, uf: "SP" }]),
    );
    const res = await request(app).get("/api/lpc?cnpj=11111111000111");
    expect(res.status).toBe(200);
    expect(res.body.cidade.nome).toBe("SAO PAULO");
  });

  it("400 quando só o produto é informado", async () => {
    const res = await request(app).get("/api/lpc?produto=GASOLINA");
    expect(res.status).toBe(400);
    expect(queriesMock.getPostosEPrecos).not.toHaveBeenCalled();
  });

  it("cidade é null quando não há município nem postos", async () => {
    queriesMock.getPostosEPrecos.mockResolvedValue({ rows: [] });
    const res = await request(app).get("/api/lpc?uf=SP");
    expect(res.status).toBe(200);
    expect(res.body.cidade).toBeNull();
    expect(dbMock.select).not.toHaveBeenCalled();
  });

  it("500 quando a consulta ao banco falha", async () => {
    queriesMock.getPostosEPrecos.mockRejectedValue(new Error("db off"));
    const res = await request(app).get("/api/lpc?uf=SP");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: "internal_error",
      message: "Erro interno do servidor",
    });
  });

  it("200 ao filtrar por cnpj", async () => {
    queriesMock.getPostosEPrecos.mockResolvedValue({ rows: [linha] });
    dbMock.select.mockReturnValue(chain([]));
    const res = await request(app).get("/api/lpc?cnpj=11111111000111");
    expect(res.status).toBe(200);
  });
});

describe("validação da busca", () => {
  it.each(["uf=SAO", "cnpj=123", "municipio=a&municipio=b"])(
    "400 para parâmetro fora do formato (%s)",
    async (qs) => {
      const res = await request(app).get(`/api/lpc?${qs}`);
      expect(res.status).toBe(400);
      expect(res.body.error).toBe("invalid query");
      expect(queriesMock.getPostosEPrecos).not.toHaveBeenCalled();
    },
  );

  it("parâmetro vazio vale como não informado", async () => {
    const res = await request(app).get("/api/lpc?uf=&cnpj=");
    expect(res.body.error).toBe("no filters");
  });

  it("autocomplete com `cidade` repetida devolve lista vazia", async () => {
    const res = await request(app).get("/api/postos/cidades?cidade=aa&cidade=bb");
    expect(res.body).toEqual([]);
    expect(dbMock.selectDistinct).not.toHaveBeenCalled();
  });
});

describe("GET /api/lpc/coordinates", () => {
  it("200 com postos próximos e total", async () => {
    queriesMock.getByCoordinates.mockResolvedValue({
      rows: [linha],
      rowCount: 1,
    });
    const res = await request(app).get("/api/lpc/coordinates?lat=-23.5&lng=-46.6");
    expect(res.status).toBe(200);
    expect(res.body.totalPostos).toBe(1);
    expect(res.body.postos[0].cnpj).toBe(linha.cnpj);
  });

  it("conta postos, não linhas de preço, e devolve a distância", async () => {
    queriesMock.getByCoordinates.mockResolvedValue({
      rows: [
        { ...linha, distancia_metros: 1234.6 },
        { ...linha, produto: "ETANOL", distancia_metros: 1234.6 },
      ],
      rowCount: 2,
    });
    const res = await request(app).get("/api/lpc/coordinates?lat=-23.5&lng=-46.6");
    expect(res.body.totalPostos).toBe(1);
    expect(res.body.postos[0].distancia).toBe(1235);
  });

  it("400 para raio fora do intervalo", async () => {
    const res = await request(app).get(
      "/api/lpc/coordinates?lat=-23.5&lng=-46.6&raio=500000",
    );
    expect(res.status).toBe(400);
    expect(queriesMock.getByCoordinates).not.toHaveBeenCalled();
  });

  it("400 quando lat/lng ausentes", async () => {
    const res = await request(app).get("/api/lpc/coordinates");
    expect(res.status).toBe(400);
    expect(queriesMock.getByCoordinates).not.toHaveBeenCalled();
  });

  it.each(["lat=abc&lng=-46", "lat=95&lng=-46", "lat=-23&lng=200"])(
    "400 para coordenadas inválidas (%s)",
    async (qs) => {
      const res = await request(app).get(`/api/lpc/coordinates?${qs}`);
      expect(res.status).toBe(400);
    },
  );

  it("passa lat/lng como número para a query", async () => {
    queriesMock.getByCoordinates.mockResolvedValue({ rows: [], rowCount: 0 });
    await request(app).get("/api/lpc/coordinates?lat=-23.5&lng=-46.6");
    expect(queriesMock.getByCoordinates).toHaveBeenCalledWith(-23.5, -46.6, 5000);
  });
});

describe("rotas LPC por CNPJ / municípios", () => {
  it("GET /api/lpc/:id devolve os preços do CNPJ", async () => {
    dbMock.select.mockReturnValue(chain([{ cnpj: "1", produto: "GASOLINA" }]));
    const res = await request(app).get("/api/lpc/1");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ cnpj: "1", produto: "GASOLINA" }]);
  });

  it("GET /api/lpc/municipios lista municípios", async () => {
    dbMock.select.mockReturnValue(chain([]));
    dbMock.selectDistinct.mockReturnValue(chain([{ municipio: "SAO PAULO" }]));
    const res = await request(app).get("/api/lpc/municipios");
    expect(res.body).toEqual([{ municipio: "SAO PAULO" }]);
  });
});

describe("/api/postos", () => {
  it("GET / devolve lista limitada de postos", async () => {
    dbMock.select.mockReturnValue(chain([{ id: "1", nome: "POSTO" }]));
    const res = await request(app).get("/api/postos");
    expect(res.status).toBe(200);
    expect(res.body.postos).toHaveLength(1);
  });

  it("GET /cidades devolve [] para busca com menos de 2 caracteres", async () => {
    const res = await request(app).get("/api/postos/cidades?cidade=a");
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
    expect(dbMock.selectDistinct).not.toHaveBeenCalled();
  });

  it("GET /cidades devolve municípios e UFs que casam com a busca", async () => {
    dbMock.selectDistinct.mockReturnValue(
      chain([{ municipio: "CURITIBA", uf: "PR" }]),
    );
    const res = await request(app).get("/api/postos/cidades?cidade=curi");
    expect(res.status).toBe(200);
    expect(res.body.cidades).toEqual([{ municipio: "CURITIBA", uf: "PR" }]);
  });

  it("GET /geojson devolve uma FeatureCollection", async () => {
    const fc = { type: "FeatureCollection", features: [] };
    dbMock.execute.mockResolvedValue({ rows: [{ geojson: fc }] });
    const res = await request(app).get("/api/postos/geojson?municipio=curitiba");
    expect(res.status).toBe(200);
    expect(res.body.type).toBe("FeatureCollection");
  });

  it("falha do banco devolve 500 no formato padrão, sem vazar detalhes", async () => {
    dbMock.selectDistinct.mockImplementation(() => {
      throw new Error("connection refused: secret-host");
    });
    const res = await request(app).get("/api/postos/cidades?cidade=curi");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: "internal_error",
      message: "Erro interno do servidor",
    });
  });

  it("GET /geojson sem filtro devolve 400", async () => {
    const res = await request(app).get("/api/postos/geojson");
    expect(res.status).toBe(400);
    expect(dbMock.execute).not.toHaveBeenCalled();
  });

  it("GET /geojson usa o município informado como bind, em maiúsculas", async () => {
    dbMock.execute.mockResolvedValue({ rows: [{ geojson: {} }] });
    await request(app).get("/api/postos/geojson?municipio=curitiba");
    const sqlText = JSON.stringify(dbMock.execute.mock.calls[0][0]);
    expect(sqlText).toContain("CURITIBA");
    expect(sqlText).not.toContain("SAO PAULO");
  });

  it("GET /geojson aceita bbox válido", async () => {
    dbMock.execute.mockResolvedValue({
      rows: [{ geojson: { type: "FeatureCollection", features: [] } }],
    });
    const res = await request(app).get("/api/postos/geojson?bbox=-47,-24,-46,-23");
    expect(res.status).toBe(200);
    expect(res.body.features).toEqual([]);
  });

  it.each(["1,2,3", "a,b,c,d", "-46,-23,-47,-24"])(
    "GET /geojson devolve 400 para bbox inválido (%s)",
    async (bbox) => {
      const res = await request(app).get(`/api/postos/geojson?bbox=${bbox}`);
      expect(res.status).toBe(400);
    },
  );
});
