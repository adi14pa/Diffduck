import "dotenv/config";
import fs from "fs";
import path from "path";
import { CASES } from "./dataset";
import { reviewDiff, Finding } from "../src/service";
import { filesToDiff } from "../src/repo";
import { UsageTracker } from "../src/usage";
process.env.GATEWAY_URL ??= "http://localhost:3000/v1";
process.env.GATEWAY_KEY ??= "gw_live_dev";

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf("--" + k);
  return i > -1 ? process.argv[i + 1] : d;
};
const routes = arg("routes", process.env.REVIEW_ROUTE || "demo").split(","),
  modes = arg("modes", "full,noverify").split(","),
  repeat = Number(arg("repeat", "1"));
const TOL = 2; // a finding "hits" a bug if it cites the right file within ±2 lines
const BUG = /\s*\/\/ @bug (\S+)\s*$/;

function prepare(c: { id: string; path: string; code: string }) {
  const bugs: { line: number; kind: string }[] = [];
  const content = c.code
    .split("\n")
    .map((l, i) => {
      const m = l.match(BUG);
      if (m) bugs.push({ line: i + 1, kind: m[1] });
      return l.replace(BUG, "");
    })
    .join("\n");
  return { path: c.path, content, bugs };
}

async function runConfig(route: string, mode: string) {
  process.env.REVIEW_ROUTE = route;
  const usage = new UsageTracker(),
    t0 = Date.now(),
    misses: string[] = [];
  let tp = 0,
    bugs = 0,
    found = 0,
    hits = 0,
    clean = 0,
    cleanFp = 0,
    errors = 0;
  for (let r = 0; r < repeat; r++)
    for (const c of CASES) {
      const p = prepare(c);
      try {
        const fs_ = (
          await reviewDiff(
            filesToDiff([{ path: p.path, content: p.content }]),
            "Project: eval",
            undefined,
            { usage, verify: mode === "full" },
          )
        ).filter((f: Finding) => f.severity !== "nit");
        const hit = (f: Finding, b: { line: number }) =>
          f.file === p.path && Math.abs(f.line - b.line) <= TOL;
        bugs += p.bugs.length;
        found += fs_.length;
        hits += fs_.filter((f) => p.bugs.some((b) => hit(f, b))).length;
        for (const b of p.bugs)
          if (fs_.some((f) => hit(f, b))) tp++;
          else misses.push(`${c.id}:${b.kind}`);
        if (!p.bugs.length) {
          clean++;
          if (fs_.length) cleanFp++;
        }
      } catch (e) {
        errors++;
        console.error(
          `  ! ${route}/${mode}/${c.id}: ${(e as Error).message.slice(0, 120)}`,
        );
      }
    }
  const u = usage.summary(),
    precision = found ? hits / found : null,
    recall = bugs ? tp / bugs : 0;
  return {
    route,
    mode,
    recall,
    precision,
    f1:
      precision != null && precision + recall
        ? (2 * precision * recall) / (precision + recall)
        : 0,
    cleanFpRate: clean ? cleanFp / clean : 0,
    tokens: u.inputTokens + u.outputTokens,
    costUsd: u.costUsd,
    seconds: (Date.now() - t0) / 1000,
    errors,
    misses,
  };
}

(async () => {
  const rows = [];
  for (const route of routes)
    for (const mode of modes) {
      console.log(`running ${route} / ${mode} ...`);
      rows.push(await runConfig(route, mode));
    }
  const pct = (x: number | null) =>
    x == null ? "n/a" : (x * 100).toFixed(0) + "%";
  console.table(
    rows.map((r) => ({
      route: r.route,
      mode: r.mode,
      recall: pct(r.recall),
      precision: pct(r.precision),
      F1: pct(r.f1),
      "clean FP": pct(r.cleanFpRate),
      tokens: r.tokens,
      "cost $": r.costUsd.toFixed(4),
      "time s": r.seconds.toFixed(1),
      errors: r.errors,
    })),
  );
  const nBugs = CASES.reduce((n, c) => n + prepare(c).bugs.length, 0);
  const md =
    `# Eval report (${new Date().toISOString()})\n\n${CASES.length} cases (${nBugs} planted bugs), repeat=${repeat}, ±${TOL}-line match, nits excluded.\n\n| route | mode | recall | precision | F1 | clean-code FP | tokens | cost | time | errors |\n|---|---|---|---|---|---|---|---|---|---|\n` +
    rows
      .map(
        (r) =>
          `| ${r.route} | ${r.mode} | ${pct(r.recall)} | ${pct(r.precision)} | ${pct(r.f1)} | ${pct(r.cleanFpRate)} | ${r.tokens} | $${r.costUsd.toFixed(4)} | ${r.seconds.toFixed(1)}s | ${r.errors} |`,
      )
      .join("\n") +
    `\n\nMissed bugs:\n` +
    rows
      .map((r) => `- ${r.route}/${r.mode}: ${r.misses.join(", ") || "none"}`)
      .join("\n") +
    "\n";
  fs.mkdirSync(path.join(__dirname, "results"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "REPORT.md"), md);
  console.log("wrote eval/REPORT.md");
})();
