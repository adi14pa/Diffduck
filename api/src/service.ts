import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";
import { reviewGraph, Finding } from "./graph";
import { jsonChain } from "./llm";
import { batch, splitDiff } from "./diff";
import { EXPLAIN_SYS } from "./prompts";
import type { UsageTracker } from "./usage";
export type { Finding };

export async function reviewDiff(
  diff: string,
  context = "",
  onProgress?: (pct: number, stage: string) => void,
  opts: { usage?: UsageTracker; verify?: boolean } = {},
): Promise<Finding[]> {
  const out = await reviewGraph.invoke(
    { diff, context },
    {
      maxConcurrency: 3,
      callbacks: opts.usage ? [opts.usage] : [],
      configurable: {
        verify: opts.verify,
        progress: { done: 0, cb: onProgress },
      },
    },
  );
  await awaitAllCallbacks();
  onProgress?.(95, "Finalizing");
  return out.findings ?? [];
}

export async function explainDiff(
  diff: string,
  title = "",
  body = "",
  usage?: UsageTracker,
) {
  const files = splitDiff(diff);
  const r = await jsonChain<Record<string, any>>(
    process.env.EXPLAIN_ROUTE || "smart",
    EXPLAIN_SYS,
  ).invoke(
    {
      input: `PR title: ${title}\nPR description: ${body.slice(0, 2000)}\nChanged files:\n${files.map((f) => `- ${f.path}`).join("\n")}\n\nDiff (truncated):\n${batch(files, 20000)[0] ?? ""}`,
    },
    { callbacks: usage ? [usage] : [] },
  );
  await awaitAllCallbacks();
  return r;
}
