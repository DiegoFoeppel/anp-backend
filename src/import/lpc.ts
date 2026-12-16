// Transforma o arquivo semanal do LPC (.xlsx ou .csv) nas linhas de precos_lpc.
// Só funções puras; a gravação no banco fica em importarLpc.ts.
import Papa from "papaparse";
import { lerXlsx, type Celula } from "./xlsx";

export type LinhaLpc = {
  cnpj: string;
  razaoSocial: string | null;
  fantasia: string | null;
  endereco: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  municipio: string | null;
  estado: string | null;
  bandeira: string | null;
  produto: string;
  unidadeMedida: string | null;
  precoRevenda: number;
  dataColeta: string; // AAAA-MM-DD
};

// nome da coluna no arquivo da ANP, sem acento -> campo
const COLUNAS: Record<string, keyof LinhaLpc> = {
  CNPJ: "cnpj",
  RAZAO: "razaoSocial",
  FANTASIA: "fantasia",
  ENDERECO: "endereco",
  NUMERO: "numero",
  COMPLEMENTO: "complemento",
  BAIRRO: "bairro",
  CEP: "cep",
  MUNICIPIO: "municipio",
  ESTADO: "estado",
  BANDEIRA: "bandeira",
  PRODUTO: "produto",
  "UNIDADE DE MEDIDA": "unidadeMedida",
  "PRECO DE REVENDA": "precoRevenda",
  "DATA DA COLETA": "dataColeta",
};

const semAcento = (v: Celula | undefined) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toUpperCase();

const texto = (v: Celula | undefined) => String(v ?? "").trim() || null;

// CNPJ e CEP vêm como número no arquivo da ANP: recompõe os zeros à esquerda
const comZeros = (v: Celula | undefined, tamanho: number) => {
  const digitos = String(v ?? "").replace(/\D/g, "");
  if (!digitos || digitos.length > tamanho) return null;
  return digitos.padStart(tamanho, "0");
};

const preco = (v: Celula | undefined) => {
  const n =
    typeof v === "number"
      ? v
      : Number(String(v ?? "").replace(/[^\d,.]/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 1000) / 1000 : null;
};

const data = (v: Celula | undefined) => {
  if (typeof v === "number") {
    // número de série do Excel: dias desde 30/12/1899
    return new Date(Date.UTC(1899, 11, 30 + Math.floor(v))).toISOString().slice(0, 10);
  }
  const m = String(v ?? "").trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

export const paraLinhas = (tabela: Celula[][]) => {
  // o relatório tem um cabeçalho institucional antes da tabela
  const inicio = tabela.findIndex((l) => semAcento(l?.[0]) === "CNPJ");
  if (inicio < 0) throw new Error('Cabeçalho "CNPJ" não encontrado no arquivo');

  const campos = Array.from(tabela[inicio], (c) => COLUNAS[semAcento(c)]);
  const faltando = Object.entries(COLUNAS).filter(([, campo]) => !campos.includes(campo));
  if (faltando.length > 0) {
    throw new Error(`Colunas ausentes: ${faltando.map(([nome]) => nome).join(", ")}`);
  }

  const linhas: LinhaLpc[] = [];
  let invalidas = 0;

  for (const bruta of tabela.slice(inicio + 1)) {
    if (!bruta || bruta.every((c) => texto(c) === null)) continue;

    const v: Partial<Record<keyof LinhaLpc, Celula>> = {};
    campos.forEach((campo, i) => {
      if (campo) v[campo] = bruta[i] ?? null;
    });

    const cnpj = comZeros(v.cnpj, 14);
    const produto = texto(v.produto);
    const precoRevenda = preco(v.precoRevenda);
    const dataColeta = data(v.dataColeta);

    if (!cnpj || !produto || precoRevenda === null || !dataColeta) {
      invalidas++;
      continue;
    }

    linhas.push({
      cnpj,
      razaoSocial: texto(v.razaoSocial),
      fantasia: texto(v.fantasia),
      endereco: texto(v.endereco),
      numero: texto(v.numero),
      complemento: texto(v.complemento),
      bairro: texto(v.bairro),
      cep: comZeros(v.cep, 8),
      municipio: texto(v.municipio),
      estado: texto(v.estado),
      bandeira: texto(v.bandeira),
      produto,
      unidadeMedida: texto(v.unidadeMedida),
      precoRevenda,
      dataColeta,
    });
  }

  // uma linha por posto, produto e dia
  const unicas = new Map(linhas.map((l) => [`${l.cnpj}|${l.produto}|${l.dataColeta}`, l]));

  return { linhas: [...unicas.values()], invalidas };
};

const decodificarCsv = (buffer: Buffer) => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    // CSV salvo pelo Excel no Windows
    return new TextDecoder("windows-1252").decode(buffer);
  }
};

export const lerArquivo = (nome: string, buffer: Buffer) =>
  paraLinhas(
    nome.toLowerCase().endsWith(".xlsx")
      ? lerXlsx(buffer)
      : Papa.parse<string[]>(decodificarCsv(buffer), { skipEmptyLines: true }).data,
  );
