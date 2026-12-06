import { Response } from "express";

/**
 * Resposta padrão para falhas internas: 500 com { error, message }.
 * O erro real vai só para o log, para não vazar detalhes do banco.
 */
export const sendInternalError = (res: Response, err: unknown, ctx: string) => {
  console.error(`Erro em ${ctx}:`, err);
  return res.status(500).json({
    error: "internal_error",
    message: "Erro interno do servidor",
  });
};
