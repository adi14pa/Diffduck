import { Annotation, END, Send, START, StateGraph } from "@langchain/langgraph";
import { jsonChain } from "./llm";
import { annotate, batch, FileDiff, splitDiff } from "./diff";
import { REVIEW_SYS, VERIFY_SYS } from "./prompts";

export interface Finding { file: string; line: number; severity: "critical" | "high" | "medium" | "low" | "nit";
  category: string; title: string; message: string; suggestion?: string }

const State = Annotation.Root({
  diff: Annotation<string>(),
  context: Annotation<string>(),
  files: Annotation<FileDiff[]>(),
  batches: Annotation<string[]>(),
  raw: Annotation<Finding[]>({ reducer: (a, b) => a.concat(b), default: () => [] }),  // merged from parallel reviewers
  findings: Annotation<Finding[]>(),                                                   // verified + sorted result
});

const route = () => process.env.REVIEW_ROUTE || "smart";
const report = (cfg: any, pct: number, stage: string) => cfg?.configurable?.progress?.cb?.(pct, stage);
const RANK = { critical: 0, high: 1, medium: 2, low: 3, nit: 4 } as const;


function snippet(files: FileDiff[], f: Finding) {
  const p = files.find(x => x.path === f.file); if (!p) return "";
  const lines = annotate(p.patch).split("\n"), i = lines.findIndex(l => l.startsWith(f.line + "|"));
  return i < 0 ? "" : lines.slice(Math.max(0, i - 3), i + 4).join("\n");
}


const fanOut = (s: typeof State.State): Send[] | string =>
  s.batches.length ? s.batches.map(b => new Send("review", { batch: b, total: s.batches.length, context: s.context })) : "finalize";

export const reviewGraph = new StateGraph(State)
  .addNode("triage", (s) => { const files = splitDiff(s.diff); return { files, batches: batch(files) }; })   // drop lockfiles/binaries, batch by size
  .addNode("review", async (p: any, cfg: any) => {
    const r = await jsonChain<{ findings: Finding[] }>(
      route(),
      REVIEW_SYS,
    ).invoke({ input: `${p.context}\n${p.batch}` }, cfg);
    const pr = cfg?.configurable?.progress; if (pr) { pr.done++; report(cfg, 15 + Math.round((60 * pr.done) / p.total), `Reviewing batch ${pr.done}/${p.total}`); }
    return { raw: r.findings ?? [] };
  })
  .addNode("verify", async (s, cfg) => {
    report(cfg, 80, "Verifying findings");
    const grounded = (s.raw ?? [])
      .filter((f) => RANK[f.severity] !== undefined)
      .sort((a, b) => RANK[a.severity] - RANK[b.severity])
      .map((f) => ({ f, code: snippet(s.files, f) }))
      .filter((x) => x.code)
      .slice(0, 40);
    if (cfg?.configurable?.verify === false)
      return { findings: grounded.map((x) => x.f) }; 
    const r = await jsonChain<{
      verdicts?: { id: number; valid: boolean; confidence: number }[];
    }>(route(), VERIFY_SYS).invoke(
      {
        input: JSON.stringify(
          grounded.map((x, id) => ({
            id,
            severity: x.f.severity,
            title: x.f.title,
            message: x.f.message,
            file: x.f.file,
            line: x.f.line,
            code: x.code,
          })),
        ),
      },
      cfg,
    );
    if (!r.verdicts) return { findings: grounded.map((x) => x.f) };
    const keep = new Set(
      r.verdicts.filter((v) => v.valid && v.confidence >= 0.5).map((v) => v.id),
    );
    return { findings: grounded.filter((_, i) => keep.has(i)).map((x) => x.f) };
  })
  .addNode("finalize", (s) => {
    const seen = new Set<string>();
    return { findings: (s.findings ?? []).filter(f => { const k = `${f.file}:${f.line}:${f.title}`; return !seen.has(k) && seen.add(k); })
      .sort((a, b) => RANK[a.severity] - RANK[b.severity]) };
  })
  .addEdge(START, "triage")
  .addConditionalEdges("triage", fanOut, ["review", "finalize"])
  .addEdge("review", "verify")                   
  .addEdge("verify", "finalize")
  .addEdge("finalize", END)
  .compile();
