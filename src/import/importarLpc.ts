// Importa o levantamento semanal de preços (LPC) para postos_combustivel.precos_lpc.
//
//   npm run importar:lpc -- "C:/caminho/revendas_lpc_AAAA-MM-DD_AAAA-MM-DD.xlsx"
//   npm run importar:lpc -- --simular "C:/caminho/arquivo.xlsx"
//
// Pode rodar de novo com o mesmo arquivo: as linhas com o mesmo posto, produto
// e data são substituídas, não duplicadas.
//
// Usa o `pg` direto porque as colunas do banco diferem de db/schema.ts
// (preco_revenda é numérico e existe preco_revenda_num).
import "dotenv/config";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import pg from "pg";
import { lerArquivo, type LinhaLpc } from "./lpc";

const TABELA = "postos_combustivel.precos_lpc";
const LOTE = 2000;

type Coluna = [string, string, (l: LinhaLpc) => string | number | null];

const COLUNAS: Coluna[] = [
  ["cnpj", "text", (l: LinhaLpc) => l.cnpj],
  ["razao_social", "text", (l: LinhaLpc) => l.razaoSocial],
  ["fantasia", "text", (l: LinhaLpc) => l.fantasia],
  ["endereco", "text", (l: LinhaLpc) => l.endereco],
  ["numero", "text", (l: LinhaLpc) => l.numero],
  ["complemento", "text", (l: LinhaLpc) => l.complemento],
  ["bairro", "text", (l: LinhaLpc) => l.bairro],
  ["cep", "text", (l: LinhaLpc) => l.cep],
  ["municipio", "text", (l: LinhaLpc) => l.municipio],
  ["estado", "text", (l: LinhaLpc) => l.estado],
  ["bandeira", "text", (l: LinhaLpc) => l.bandeira],
  ["produto", "text", (l: LinhaLpc) => l.produto],
  ["unidade_medida", "text", (l: LinhaLpc) => l.unidadeMedida],
  ["preco_revenda", "double precision", (l: LinhaLpc) => l.precoRevenda],
  ["preco_revenda_num", "numeric", (l: LinhaLpc) => l.precoRevenda],
  ["data_coleta", "date", (l: LinhaLpc) => l.dataColeta],
];

const gravar = async (linhas: LinhaLpc[]) => {
  const cliente = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await cliente.connect();

  try {
    await cliente.query("BEGIN");

    const { rowCount: substituidas } = await cliente.query(
      `DELETE FROM ${TABELA}
       WHERE (cnpj, produto, data_coleta) IN
         (SELECT * FROM unnest($1::text[], $2::text[], $3::date[]))`,
      [
        linhas.map((l) => l.cnpj),
        linhas.map((l) => l.produto),
        linhas.map((l) => l.dataColeta),
      ],
    );

    const nomes = COLUNAS.map(([nome]) => nome).join(", ");
    const parametros = COLUNAS.map(([, tipo], i) => `$${i + 1}::${tipo}[]`).join(", ");

    for (let i = 0; i < linhas.length; i += LOTE) {
      const lote = linhas.slice(i, i + LOTE);
      await cliente.query(
        `INSERT INTO ${TABELA} (${nomes}) SELECT * FROM unnest(${parametros})`,
        COLUNAS.map(([, , valor]) => lote.map(valor)),
      );
    }

    await cliente.query("COMMIT");
    return substituidas ?? 0;
  } catch (err) {
    await cliente.query("ROLLBACK");
    throw err;
  } finally {
    await cliente.end();
  }
};

const main = async () => {
  const args = process.argv.slice(2);
  const simular = args.includes("--simular");
  const arquivos = args.filter((a) => !a.startsWith("--"));

  if (arquivos.length === 0) {
    throw new Error("Informe o caminho do arquivo .xlsx ou .csv do LPC");
  }

  for (const arquivo of arquivos) {
    const { linhas, invalidas } = lerArquivo(arquivo, readFileSync(arquivo));

    // muitas linhas ruins indicam que o formato do arquivo mudou
    if (linhas.length === 0 || invalidas > linhas.length * 0.01) {
      throw new Error(
        `${basename(arquivo)}: ${invalidas} linhas inválidas e ${linhas.length} válidas; nada foi gravado`,
      );
    }

    const datas = linhas.map((l) => l.dataColeta).sort();
    console.log(
      `${basename(arquivo)}: ${linhas.length} linhas, ${new Set(linhas.map((l) => l.cnpj)).size} postos, ` +
        `coleta de ${datas[0]} a ${datas.at(-1)}, ${invalidas} inválidas`,
    );

    if (simular) {
      console.log("Simulação: nada foi gravado.");
      continue;
    }

    const substituidas = await gravar(linhas);
    console.log(`Gravado: ${linhas.length} linhas (${substituidas} já existiam e foram substituídas).`);
  }
};

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
