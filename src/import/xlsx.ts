// Leitor mínimo de .xlsx (primeira planilha), suficiente para os arquivos da ANP.
// Um .xlsx é um zip com XMLs; ler direto evita passar pelo Excel, que perde os
// zeros à esquerda ao exportar CSV.
import { inflateRawSync } from "node:zlib";

export type Celula = string | number | null;

const lerZip = (buffer: Buffer) => {
  // fim do diretório central: assinatura PK\5\6, procurada de trás para frente
  const fim = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (fim < 0) throw new Error("Arquivo .xlsx inválido (não é um zip)");

  const total = buffer.readUInt16LE(fim + 10);
  let pos = buffer.readUInt32LE(fim + 16);
  const entradas = new Map<string, () => string>();

  for (let i = 0; i < total; i++) {
    const metodo = buffer.readUInt16LE(pos + 10);
    const tamanho = buffer.readUInt32LE(pos + 20);
    const tamNome = buffer.readUInt16LE(pos + 28);
    const tamExtra = buffer.readUInt16LE(pos + 30);
    const tamComentario = buffer.readUInt16LE(pos + 32);
    const local = buffer.readUInt32LE(pos + 42);
    const nome = buffer.toString("utf8", pos + 46, pos + 46 + tamNome);

    entradas.set(nome, () => {
      const inicio =
        local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      const dados = buffer.subarray(inicio, inicio + tamanho);
      return (metodo === 8 ? inflateRawSync(dados) : dados).toString("utf8");
    });

    pos += 46 + tamNome + tamExtra + tamComentario;
  }

  return entradas;
};

const ENTIDADES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const decodificar = (texto: string) =>
  texto.replace(/&(#x?[0-9a-f]+|\w+);/gi, (tudo, e: string) => {
    if (e[0] !== "#") return ENTIDADES[e] ?? tudo;
    const hex = e[1] === "x" || e[1] === "X";
    return String.fromCodePoint(parseInt(e.slice(hex ? 2 : 1), hex ? 16 : 10));
  });

// junta todos os <t> de um trecho (texto com formatação vem em vários pedaços)
const textoDe = (xml: string) =>
  decodificar(
    [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""),
  );

// "C12" -> 2
const indiceDaColuna = (ref: string) =>
  [...ref.replace(/\d+/g, "")].reduce(
    (acc, letra) => acc * 26 + letra.charCodeAt(0) - 64,
    0,
  ) - 1;

export const lerXlsx = (buffer: Buffer): Celula[][] => {
  const zip = lerZip(buffer);
  const planilha = zip.get("xl/worksheets/sheet1.xml");
  if (!planilha) throw new Error("Planilha não encontrada no .xlsx");

  const compartilhados = [
    ...(zip.get("xl/sharedStrings.xml")?.() ?? "").matchAll(
      /<si>([\s\S]*?)<\/si>/g,
    ),
  ].map((m) => textoDe(m[1]));

  const linhas: Celula[][] = [];

  for (const linha of planilha().matchAll(/<row[^>]*?>([\s\S]*?)<\/row>/g)) {
    const celulas: Celula[] = [];

    for (const c of linha[1].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, atributos, corpo = ""] = c;
      const ref = atributos.match(/r="([A-Z]+\d+)"/)?.[1];
      if (!ref) continue;

      const tipo = atributos.match(/t="(\w+)"/)?.[1];
      const valor = corpo.match(/<v>([\s\S]*?)<\/v>/)?.[1];

      let conteudo: Celula = null;
      if (tipo === "inlineStr") conteudo = textoDe(corpo);
      else if (valor === undefined) conteudo = null;
      else if (tipo === "s") conteudo = compartilhados[Number(valor)] ?? null;
      else if (tipo === "str") conteudo = decodificar(valor);
      else conteudo = Number(valor);

      celulas[indiceDaColuna(ref)] = conteudo;
    }

    linhas.push(celulas);
  }

  return linhas;
};
