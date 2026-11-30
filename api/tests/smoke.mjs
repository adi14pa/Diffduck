// End-to-end: API -> background job -> gateway -> result. Run with API + mock gateway up.
const BASE = process.env.BASE || "http://localhost:4000";
const diff = "diff --git a/app.js b/app.js\n@@ -0,0 +1,3 @@\n+const x = eval(input);\n+const password = \"hunter2\";\n+console.log(x);";
const post = (b) => fetch(BASE + "/api/jobs", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
async function run(b) { const { id } = await (await post(b)).json();
  for (let i = 0; i < 50; i++) { const j = await (await fetch(`${BASE}/api/jobs/${id}`)).json();
    if (j.state === "completed") return j.result; if (j.state === "failed") throw new Error(j.error); await new Promise(r => setTimeout(r, 300)); }
  throw new Error("timeout"); }
let ok = 0; const check = (n, c) => { console.log(c ? "PASS" : "FAIL", n); if (c) ok++; else process.exitCode = 1; };
const r1 = await run({ mode: "review", diff });
check("finds eval as critical on line 1", r1.findings.some(f => f.title.includes("eval") && f.severity === "critical" && f.line === 1));
check("finds hardcoded secret", r1.findings.some(f => f.title.includes("secret")));
check("first run is not cached", r1.cached === false);
check("identical diff served from cache", (await run({ mode: "review", diff })).cached === true);
check("explain mode returns summary", !!(await run({ mode: "explain", diff })).explanation?.summary);
check("rejects empty input with 400", (await post({ mode: "review" })).status === 400);
let limited = 0; for (let i = 0; i < 30; i++) if ((await post({ mode: "review", diff })).status === 429) limited++;
check("rate limiter returns 429 after limit", limited > 0);
console.log(`${ok}/7 passed`);
