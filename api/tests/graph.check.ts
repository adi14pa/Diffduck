// Integration check of the LangGraph agent. Needs gateway (:3000) + mock provider (:3100) running.
process.env.GATEWAY_URL ??= "http://localhost:3000/v1"; process.env.GATEWAY_KEY ??= "gw_live_dev";
process.env.REVIEW_ROUTE ??= "demo"; process.env.EXPLAIN_ROUTE ??= "demo";
import { explainDiff, reviewDiff } from "../src/service";

const diff = "diff --git a/app.js b/app.js\n@@ -0,0 +1,3 @@\n+const x = eval(input);\n+const password = \"hunter2\";\n+console.log(x);\ndiff --git a/package-lock.json b/package-lock.json\n@@ -0,0 +1 @@\n+{}";
let bad = 0; const check = (n: string, c: boolean) => { console.log(c ? "PASS" : "FAIL", n); if (!c) bad++; };
(async () => {
  const steps: string[] = [];
  const f = await reviewDiff(diff, "PR: test", (pct, stage) => steps.push(`${pct}% ${stage}`));
  console.log("progress:", steps.join(" | "));
  check("3 findings after verify", f.length === 3);
  check("sorted by severity (critical first)", f[0]?.severity === "critical" && f[0].line === 1 && f[0].title.includes("eval"));
  check("emits progress through review + verify", steps.some(s => s.includes("Reviewing")) && steps.some(s => s.includes("Verifying")));
  check("empty diff returns no findings (skips LLM)", (await reviewDiff("", "")).length === 0);
  check("explain chain returns a summary", !!(await explainDiff(diff, "t", "")).summary);
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
