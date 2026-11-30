import fs from "fs";

export const cfg = JSON.parse(fs.readFileSync(process.env.ROUTES_FILE || "routes.json", "utf8"));
const MOCK = process.env.MOCK_URL || "http://localhost:3100";


const PROVIDERS: Record<string, { baseURL: string; key?: string }> = {
  openai:    { baseURL: "https://api.openai.com/v1", key: process.env.OPENAI_API_KEY },
  groq:      { baseURL: "https://api.groq.com/openai/v1", key: process.env.GROQ_API_KEY },
  anthropic: { baseURL: "https://api.anthropic.com/v1", key: process.env.ANTHROPIC_API_KEY },
  gemini:    { baseURL: "https://generativelanguage.googleapis.com/v1beta/openai", key: process.env.GEMINI_API_KEY },
  mock:      { baseURL: `${MOCK}/a/v1`, key: "mock" },   
  mock2:     { baseURL: `${MOCK}/b/v1`, key: "mock" },   
};


const buckets = new Map<string, { t: number; ts: number }>();
export function allow(key: string, rpm: number) {
  const now = Date.now(), b = buckets.get(key) ?? { t: rpm, ts: now };
  b.t = Math.min(rpm, b.t + ((now - b.ts) / 1000) * (rpm / 60)); b.ts = now;
  const ok = b.t >= 1; if (ok) b.t -= 1;
  buckets.set(key, b); return ok;
}

const fails = new Map<string, { n: number; until: number }>();
const openUntil = new Map<string, number>();
export const resetBreakers = () => { const n = openUntil.size + fails.size; openUntil.clear(); fails.clear(); return n; };

export class HttpErr extends Error { constructor(public status: number, public body: string) { super(body); } }
interface Target { provider: string; model: string; timeoutMs: number }

const retryable = (e: any) => !(e instanceof HttpErr) || e.status === 429 || e.status >= 500;
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function call(t: Target, body: any) {
  const p = PROVIDERS[t.provider];

  console.log("========== LLM REQUEST DEBUG ==========");
  console.log("Provider:", t.provider);
  console.log("Model:", t.model);
  console.log("Response format:", JSON.stringify(body.response_format));
  console.log("Messages count:", body.messages?.length);
  console.log("========================================");

  const res = await fetch(`${p.baseURL}/chat/completions`, { method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${p.key}` },
    body: JSON.stringify({ ...body, model: t.model, stream: false }), signal: AbortSignal.timeout(t.timeoutMs) });
  const text = await res.text();
  if (!res.ok) throw new HttpErr(res.status, text);
  return JSON.parse(text);
}

export async function execute(route: string, body: any) {
  if (!cfg.routes[route]) throw new HttpErr(404, `Unknown route "${route}"`);
  const chain: Target[] = cfg.routes[route].filter((t: Target) => PROVIDERS[t.provider]?.key);
  if (!chain.length) throw new HttpErr(503, `No providers configured for route "${route}"`);
  const errors: string[] = [];
  for (const [depth, t] of chain.entries()) {
    if ((openUntil.get(t.provider) ?? 0) > Date.now()) { errors.push(`${t.provider}: circuit open`); continue; }
    for (let attempt = 0; attempt < 2; attempt++) {                  
      try {
        const data = await call(t, body);
        data.model = `${t.provider}/${t.model}`;
        fails.delete(t.provider);
        return { data, target: t, depth };
      } catch (e: any) {
        errors.push(`${t.provider}: ${e.status ?? e.name}`);
        if (!retryable(e)) throw e;
       
        const now = Date.now(), f = fails.get(t.provider);
        const rec = f && f.until > now ? f : { n: 0, until: now + 30_000 };   
        rec.n++; fails.set(t.provider, rec);
        if (rec.n >= 5) { openUntil.set(t.provider, now + 30_000); fails.delete(t.provider); break; }
        await sleep(200 * 2 ** attempt + Math.random() * 100);     
      }
    }
  }
  throw new HttpErr(502, `All providers failed: ${errors.join(", ")}`);
}
