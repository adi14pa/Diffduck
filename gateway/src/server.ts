import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import { Pool } from "pg";
import { allow, cfg, execute, HttpErr, resetBreakers } from "./core";

const app = express();
app.use(express.json({ limit: "2mb" }));
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
pool.query(`CREATE TABLE IF NOT EXISTS request_logs(id SERIAL PRIMARY KEY, client TEXT, route TEXT, provider TEXT, status INT,
  latency_ms INT, fallback_depth INT, error TEXT, created_at TIMESTAMPTZ DEFAULT now())`).catch(() => console.warn("Postgres unavailable: request logging disabled"));

function auth(req: Request, res: Response, next: NextFunction) {
  const key = (req.headers.authorization || "").replace("Bearer ", ""), c = cfg.keys[key];
  if (!c) return res.status(401).json({ error: { message: "Invalid API key" } });
  (req as any).client = { key, ...c }; next();
}

app.post("/v1/chat/completions", auth, async (req, res) => {
  const c = (req as any).client, t0 = Date.now();
  let provider = "-", depth = 0, status = 200, error: string | undefined;
  if (!(await allow(c.key, c.rpm))) {
    status = 429; error = "rate limited";
    res.setHeader("Retry-After", Math.ceil(60 / c.rpm)).status(429).json({ error: { message: "Gateway rate limit exceeded" } });
  } else {
    try {
      const r = await execute(req.body.model, req.body);
      provider = r.target.provider; depth = r.depth;
      res.setHeader("x-gateway-provider", provider).setHeader("x-gateway-fallback-depth", depth).json(r.data);
    } catch (e: any) {
      status = e instanceof HttpErr ? e.status : 502; error = String(e.message).slice(0, 300);
      res.status(status).json({ error: { message: error } });
    }
  }
  pool.query("INSERT INTO request_logs(client,route,provider,status,latency_ms,fallback_depth,error) VALUES($1,$2,$3,$4,$5,$6,$7)",
    [c.name, req.body?.model, provider, status, Date.now() - t0, depth, error ?? null]).catch(() => {});
});

app.get("/admin/stats", auth, async (_q, res) => {
  const { rows } = await pool.query(`SELECT provider, count(*)::int requests, round(avg(latency_ms))::int avg_ms,
    sum((fallback_depth>0)::int)::int fallbacks, sum((status>=400)::int)::int errors
    FROM request_logs WHERE created_at > now() - interval '1 hour' GROUP BY provider ORDER BY requests DESC`);
  res.json(rows);
});
app.post("/admin/breakers/reset", auth, async (_q, res) => {
  res.json({ reset: resetBreakers() });
});
app.get("/healthz", (_q, r) => r.json({ ok: true }));
app.listen(process.env.PORT || 3000, () => console.log("LLM gateway on :" + (process.env.PORT || 3000)));
