import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { comprimirJson } from "../src/utils/compressao";

const app = express();
app.use(comprimirJson);
app.get("/grande", (_req, res) => void res.json({ texto: "a".repeat(5000) }));
app.get("/pequena", (_req, res) => void res.json({ ok: true }));

describe("compressão das respostas", () => {
  it("comprime resposta grande e o conteúdo chega igual", async () => {
    const res = await request(app).get("/grande").set("Accept-Encoding", "gzip");
    expect(res.headers["content-encoding"]).toBe("gzip");
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body.texto).toHaveLength(5000);
  });

  it("não comprime resposta pequena", async () => {
    const res = await request(app).get("/pequena").set("Accept-Encoding", "gzip");
    expect(res.headers["content-encoding"]).toBeUndefined();
    expect(res.body).toEqual({ ok: true });
  });

  it("respeita quem não aceita gzip", async () => {
    const res = await request(app)
      .get("/grande")
      .set("Accept-Encoding", "identity");
    expect(res.headers["content-encoding"]).toBeUndefined();
  });
});
