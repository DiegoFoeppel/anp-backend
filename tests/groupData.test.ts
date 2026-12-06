import { describe, it, expect, vi } from "vitest";

vi.mock("../src/db", () => ({ db: {}, mySchema: {} }));

import { groupData, parsePreco } from "../src/db/queries";

const base = {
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
  produto: null,
  preco: null,
  dataColeta: null,
};

describe("groupData", () => {
  it("retorna estrutura vazia quando não há dados", async () => {
    const r = await groupData(undefined);
    expect(r.accPostos).toEqual({});
    expect(r.setBairros.size).toBe(0);
    expect(r.setBandeiras.size).toBe(0);
  });

  it("agrupa várias linhas do mesmo CNPJ em um único posto com lista de preços", async () => {
    const r = await groupData([
      { ...base, produto: "GASOLINA", preco: "6,10", dataColeta: "2026-12-01" },
      { ...base, produto: "ETANOL", preco: "4,50", dataColeta: "2026-12-01" },
    ]);
    expect(Object.keys(r.accPostos)).toEqual([base.cnpj]);
    expect(r.accPostos[base.cnpj].precos).toEqual([
      { produto: "GASOLINA", preco: "6,10", precoNumero: 6.1, dataColeta: "2026-12-01" },
      { produto: "ETANOL", preco: "4,50", precoNumero: 4.5, dataColeta: "2026-12-01" },
    ]);
  });

  it("posto sem preço LPC aparece com precos vazio", async () => {
    const r = await groupData([base]);
    expect(r.accPostos[base.cnpj].precos).toEqual([]);
  });

  it("ignora linhas sem CNPJ", async () => {
    const r = await groupData([{ ...base, cnpj: null }]);
    expect(Object.keys(r.accPostos)).toHaveLength(0);
  });

  it("coleta bairros e bandeiras únicos, ignorando vazios", async () => {
    const r = await groupData([
      base,
      { ...base, cnpj: "22222222000122", bairro: "CENTRO" },
      { ...base, cnpj: "33333333000133", bairro: null, distribuidora: "SHELL" },
    ]);
    expect([...r.setBairros]).toEqual(["CENTRO"]);
    expect([...r.setBandeiras].sort()).toEqual(["IPIRANGA", "SHELL"]);
  });
});

describe("parsePreco", () => {
  it.each([
    ["7,29", 7.29],
    ["7.29", 7.29],
    ["R$ 5,59", 5.59],
    ["100", 100],
  ])("converte %s para %s", (entrada, esperado) => {
    expect(parsePreco(entrada)).toBe(esperado);
  });

  it.each([[null], [undefined], [""], ["abc"]])(
    "devolve null para %s",
    (entrada) => {
      expect(parsePreco(entrada as any)).toBeNull();
    },
  );
});
