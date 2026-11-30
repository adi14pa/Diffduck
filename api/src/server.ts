import "dotenv/config";
import express, { NextFunction, Request, Response } from "express";
import helmet from "helmet";
import path from "path";
import { z } from "zod";
import { enqueue, getJob } from "./jobs";
import { postReview } from "./github";
import { initDb, listReviews, getReview, pool, usageSummary } from "./db";
import { authRouter, requireAuth, checkAuthConfig, AuthedRequest } from "./auth";

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "2mb" }));
app.use(express.static(path.join(__dirname, "../public")));


const LIMIT = Number(process.env.RATE_LIMIT_PER_MIN || 20);
const hits = new Map<string, { n: number; reset: number }>();
function rateLimit(req: Request, res: Response, next: NextFunction) {
  const now = Date.now(), key = String((req as AuthedRequest).user?.id ?? req.ip ?? "?"), h = hits.get(key);
  const cur = h && h.reset > now ? h : { n: 0, reset: now + 60_000 };
  cur.n++; hits.set(key, cur);
  res.setHeader("X-RateLimit-Remaining", Math.max(0, LIMIT - cur.n));
  if (cur.n > LIMIT) return res.status(429).json({ error: "Rate limit exceeded. Try again in a minute." });
  next();
}

const Input = z.object({ mode: z.enum(["review", "explain"]), prUrl: z.string().url().optional(),
  fileUrl: z.string().url().optional(), diff: z.string().max(500_000).optional() })
  .refine(v => v.prUrl || v.fileUrl || v.diff, "Provide a PR URL, file URL or diff");

const uid = (req: Request) => (req as AuthedRequest).user!.id;

app.use("/api/auth", rateLimit, authRouter);

app.post("/api/jobs", requireAuth, rateLimit, (req, res, next) => {
  try { res.status(202).json({ id: enqueue(Input.parse(req.body), uid(req)) }); } catch (e) { next(e); }
});

app.get("/api/jobs/:id", requireAuth, (req, res) => {
  const job = getJob(req.params.id);
  if (!job || job.userId !== uid(req)) return res.status(404).json({ error: "Job not found" });
  res.json({ state: job.state, progress: job.progress, result: job.result, error: job.error });
});

app.get("/api/history", requireAuth, async (req, res, next) => {
  try { res.json(await listReviews(uid(req))); } catch (e) { next(e); }
});

app.get("/api/usage", requireAuth, async (req, res, next) => {
  try { res.json(await usageSummary(uid(req))); } catch (e) { next(e); }
});

app.get("/api/reviews/:id", requireAuth, async (req, res, next) => {
  try {
    const r = await getReview(Number(req.params.id), uid(req));
    if (!r) return res.status(404).json({ error: "Review not found" });
    res.json({ ...r.result, mode: r.mode, title: r.title, source: r.source, headSha: r.head_sha, cached: r.cached,
      prUrl: r.source.includes("/pull/") ? r.source : undefined });
  } catch (e) { next(e); }
});

app.post("/api/post-review", requireAuth, rateLimit, async (req, res, next) => {
  try {
    const { prUrl, headSha, findings } = z.object({ prUrl: z.string().url(), headSha: z.string(), findings: z.array(z.any()) }).parse(req.body);
    const comments = findings.map((x: any) => ({ path: x.file, line: x.line,
      body: `**[${String(x.severity).toUpperCase()}] ${x.title}**\n\n${x.message}${x.suggestion ? `\n\n💡 ${x.suggestion}` : ""}` }));
    await postReview(prUrl, headSha, `🦆 DiffDuck review: ${findings.length} finding(s).`, comments);
    res.json({ posted: comments.length });
  } catch (e) { next(e); }
});

app.get("/healthz", async (_q, r) => { await pool.query("SELECT 1"); r.json({ ok: true }); });

app.use((err: any, _q: Request, res: Response, _n: NextFunction) => {
  console.error(err.message);
  res.status(err.name === "ZodError" ? 400 : 500).json({ error: err.name === "ZodError" ? err.issues[0].message : err.message });
});

checkAuthConfig();   
initDb().then(() => {
  app.listen(process.env.PORT || 4000, () => console.log("API on :" + (process.env.PORT || 4000)));
});