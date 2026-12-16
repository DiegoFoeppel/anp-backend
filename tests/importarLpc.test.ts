import { describe, expect, it } from "vitest";
import { deflateRawSync } from "node:zlib";
import { lerArquivo, paraLinhas } from "../src/import/lpc";

const CABECALHO = [
  "CNPJ", "RAZÃO", "FANTASIA", "ENDEREÇO", "NÚMERO", "COMPLEMENTO", "BAIRRO",
  "CEP", "MUNICÍPIO", "ESTADO", "BANDEIRA", "PRODUTO", "UNIDADE DE MEDIDA",
  "PREÇO DE REVENDA", "DATA DA COLETA",
];

const linha = (cnpj: unknown, preco: unknown, data: unknown) => [
  cnpj, "POSTO X LTDA", "POSTO X", "RUA A", 10, "", "CENTRO", 1310100,
  "SAO PAULO", "SAO PAULO", "BRANCA", "ETANOL", "R$ / litro", preco, data,
] as (string | number)[];

// monta um .xlsx mínimo (zip com a planilha comprimida)
const xlsx = (arquivos: Record<string, string>) => {
  const locais: Buffer[] = [];
  const centrais: Buffer[] = [];
  let offset = 0;

  for (const [nome, conteudo] of Object.entries(arquivos)) {
    const n = Buffer.from(nome);
    const dados = deflateRawSync(Buffer.from(conteudo));

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(dados.length, 18);
    local.writeUInt16LE(n.length, 26);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(dados.length, 20);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(offset, 42);

    locais.push(local, n, dados);
    centrais.push(central, n);
    offset += 30 + n.length + dados.length;
  }

  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(Object.keys(arquivos).length, 10);
  fim.writeUInt32LE(offset, 16);

  return Buffer.concat([...locais, ...centrais, fim]);
};

describe("importação do LPC", () => {
  it("recompõe os zeros do CNPJ e do CEP e converte preço e data", () => {
    const { linhas, invalidas } = paraLinhas([
      ["AGÊNCIA NACIONAL DO PETRÓLEO"],
      CABECALHO,
      linha(198451000185, "7,19", "15/09/2026"),
    ]);

    expect(invalidas).toBe(0);
    expect(linhas[0]).toMatchObject({
      cnpj: "00198451000185",
      cep: "01310100",
      precoRevenda: 7.19,
      dataColeta: "2026-09-15",
      complemento: null,
      numero: "10",
    });
  });

  it("conta linhas inválidas e não repete posto, produto e dia", () => {
    const { linhas, invalidas } = paraLinhas([
      CABECALHO,
      linha(1, 5, "15/09/2026"),
      linha(1, 6, "15/09/2026"),
      linha("", 5, "15/09/2026"),
      linha(2, 0, "15/09/2026"),
      linha(3, 5, "ontem"),
    ]);

    expect(invalidas).toBe(3);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].precoRevenda).toBe(6);
  });

  it("recusa arquivo sem as colunas esperadas", () => {
    expect(() => paraLinhas([["CNPJ", "PRODUTO"]])).toThrow("Colunas ausentes");
    expect(() => paraLinhas([["outra coisa"]])).toThrow("Cabeçalho");
  });

  it("lê CSV em windows-1252", () => {
    const csv = [CABECALHO, linha("198451000185", '"7,19"', "15/09/2026")]
      .map((l) => l.join(","))
      .join("\r\n");

    const { linhas } = lerArquivo("a.csv", Buffer.from(csv, "latin1"));

    expect(linhas[0]).toMatchObject({ cnpj: "00198451000185", precoRevenda: 7.19 });
  });

  it("lê .xlsx com CNPJ numérico e data em número de série", () => {
    const textos = [...CABECALHO, "ETANOL & CIA"];
    const sst = `<sst>${textos.map((t) => `<si><t>${t.replace("&", "&amp;")}</t></si>`).join("")}</sst>`;
    const col = (i: number) => String.fromCharCode(65 + i);
    const cabecalho = CABECALHO.map((_, i) => `<c r="${col(i)}1" t="s"><v>${i}</v></c>`).join("");
    const sheet =
      `<sheetData><row r="1">${cabecalho}</row><row r="2">` +
      `<c r="A2" s="2"><v>198451000185</v></c><c r="F2" s="3"/>` +
      `<c r="L2" t="s"><v>15</v></c><c r="N2"><v>7.1900000000001</v></c>` +
      `<c r="O2" s="7"><v>46272</v></c></row></sheetData>`;

    const { linhas } = lerArquivo(
      "a.xlsx",
      xlsx({ "xl/sharedStrings.xml": sst, "xl/worksheets/sheet1.xml": sheet }),
    );

    expect(linhas[0]).toMatchObject({
      cnpj: "00198451000185",
      produto: "ETANOL & CIA",
      precoRevenda: 7.19,
      dataColeta: "2026-09-07",
    });
  });
});
