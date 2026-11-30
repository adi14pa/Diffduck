import crypto from "crypto";
import pLimit from "p-limit";
import { fetchPr, fetchFile } from "./github";
import { explainDiff, reviewDiff } from "./service";
import { cacheGet, cacheSet, saveReview } from "./db";
import { UsageTracker } from "./usage";

export interface JobInput {
  mode: "review" | "explain";
  prUrl?: string;
  fileUrl?: string;
  diff?: string;
}
export interface Job {
  id: string;
  state: "waiting" | "active" | "completed" | "failed";
  progress: { pct: number; stage: string };
  result?: any;
  error?: string;
  at: number;
  userId: number;
}

const jobs = new Map<string, Job>();
const limit = pLimit(3);
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
export const getJob = (id: string) => jobs.get(id);

export function enqueue(input: JobInput, userId: number): string {
  const job: Job = {
    id: crypto.randomUUID(),
    state: "waiting",
    progress: { pct: 0, stage: "Queued" },
    at: Date.now(),
    userId,
  };
  jobs.set(job.id, job);
  limit(() => run(job, input));
  return job.id;
}

async function run(job: Job, i: JobInput) {
  const set = (pct: number, stage: string) => {
    job.progress = { pct, stage };
  };
  job.state = "active";
  const usage = new UsageTracker();
  try {
    set(5, "Fetching source");
    const src = i.prUrl
      ? await fetchPr(i.prUrl)
      : i.fileUrl
        ? await fetchFile(i.fileUrl)
        : { title: "", body: "", headSha: "", diff: i.diff! };

    const key = sha(i.mode + src.diff);
    let result = await cacheGet(key);
    const cached = !!result;
    if (!result) {
      set(15, "Analyzing code");
      result =
        i.mode === "review"
          ? {
              findings: await reviewDiff(
                src.diff,
                `PR: ${src.title}\n${src.body.slice(0, 1000)}`,
                set,
                { usage },
              ),
            }
          : {
              explanation: await explainDiff(
                src.diff,
                src.title,
                src.body,
                usage,
              ),
            };
      await cacheSet(key, result);
    }
    const u = usage.summary(); // all zeros when the result came from the cache
    const out = {
      ...result,
      mode: i.mode,
      title: src.title,
      headSha: src.headSha,
      cached,
      source: i.prUrl || i.fileUrl || "Pasted diff",
      prUrl: i.prUrl,
    };
    const reviewId = await saveReview({
      userId: job.userId,
      usage: u,
      mode: i.mode,
      source: out.source,
      title: src.title,
      headSha: src.headSha,
      result: { ...result, usage: u },
      cached,
    });
    job.result = { ...out, usage: u, reviewId };
    set(100, "Done");
    job.state = "completed";
  } catch (e: any) {
    console.error("job failed", job.id, e.message);
    job.error = e.message;
    job.state = "failed";
  }
}

setInterval(() => {
  for (const [id, j] of jobs)
    if (Date.now() - j.at > 3_600_000) jobs.delete(id);
}, 600_000).unref();
