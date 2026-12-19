import { Request, Response } from "express";
import { z } from "zod";

// parâmetro vazio (`?uf=`) vale como não informado
const opcional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema.optional());

// número escrito na URL: recusa vazio, texto e infinito
const numero = (min: number, max: number) =>
  z
    .string()
    .min(1)
    .transform(Number)
    .pipe(z.number().min(min).max(max));

const texto = z.string().max(100);

export const buscaLpc = z.object({
  municipio: opcional(texto),
  uf: opcional(z.string().regex(/^[a-z]{2}$/i, "uf must have 2 letters")),
  cnpj: opcional(z.string().regex(/^\d{14}$/, "cnpj must have 14 digits")),
  produto: opcional(texto),
});

export const coordenadas = z.object({
  lat: numero(-90, 90),
  lng: numero(-180, 180),
});

// em metros; o teto evita devolver uma cidade inteira de uma vez
export const raioDaBusca = z.object({
  raio: numero(100, 20000).default(5000),
});

export const autocomplete = z.object({ cidade: texto.min(2) });

// devolve os dados validados ou responde 400 e devolve null
export const validar = <T extends z.ZodType>(
  schema: T,
  req: Request,
  res: Response,
  erro: { error: string; message?: string },
): z.output<T> | null => {
  const resultado = schema.safeParse(req.query);
  if (resultado.success) return resultado.data;

  res.status(400).json({
    error: erro.error,
    message: erro.message ?? resultado.error.issues[0].message,
  });
  return null;
};
