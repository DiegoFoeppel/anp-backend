import { NextFunction, Request, Response } from "express";
import { gzip } from "node:zlib";

// abaixo disso o gzip não compensa
const MINIMO_BYTES = 1024;

// comprime as respostas de `res.json` para quem aceita gzip
export const comprimirJson = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const enviar = res.json.bind(res);

  res.json = (corpo?: unknown) => {
    const texto = JSON.stringify(corpo);
    if (
      texto === undefined ||
      texto.length < MINIMO_BYTES ||
      !req.acceptsEncodings("gzip")
    ) {
      return enviar(corpo);
    }

    res.vary("Accept-Encoding");
    gzip(texto, (erro, comprimido) => {
      if (erro) return void enviar(corpo);
      res.set({
        "Content-Encoding": "gzip",
        "Content-Type": "application/json; charset=utf-8",
      });
      res.send(comprimido);
    });
    return res;
  };

  next();
};
