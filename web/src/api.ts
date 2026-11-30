export type Sev = "critical" | "high" | "medium" | "low" | "nit";
export const SEV: Sev[] = ["critical", "high", "medium", "low", "nit"];
export interface Finding {
  file: string;
  line: number;
  severity: Sev;
  category: string;
  title: string;
  message: string;
  suggestion?: string;
}
export interface Explanation {
  summary: string;
  changes: { area: string; description: string }[];
  risks: string[];
  testingNotes: string[];
  reviewFocus: string[];
}

export interface UsageInfo {
  inputTokens: number;
  outputTokens: number;
  calls: number;
  costUsd: number;
  durationMs: number;
  unpriced?: string[];
}
export interface UsageSummary {
  reviews: number;
  tokens: number;
  cost: number;
  avg_ms: number;
  cache_hits: number;
}

export interface Result {
  mode: "review" | "explain";
  title: string;
  source: string;
  cached: boolean;
  headSha?: string;
  prUrl?: string;
  findings?: Finding[];
  explanation?: Explanation;
  repo?: { reviewed: number; total: number; files: string[] };
  usage?: UsageInfo;
}
export interface HistoryItem {
  id: number;
  mode: string;
  source: string;
  title: string;
  count: number | null;
  cost?: number;
}
export interface JobState {
  state: string;
  progress?: { pct: number; stage: string };
  result?: Result;
  error?: string;
}

// Login token, kept in the browser
export const getToken = () => localStorage.getItem("diffduck_token");
export const setToken = (t: string | null) => {
  if (t) localStorage.setItem("diffduck_token", t);
  else localStorage.removeItem("diffduck_token");
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const r = await fetch(path, {
    ...init,
    headers: {
      ...(init?.headers as Record<string, string>),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  const j = await r.json();
  if (r.status === 401 && !path.startsWith("/api/auth"))
    window.dispatchEvent(new Event("diffduck-logout")); // expired or invalid token
  if (!r.ok) throw new Error(j.error || "Request failed");
  return j as T;
}

export const jsonPost = (b: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(b),
});

export const detect = (v: string): ["prUrl" | "fileUrl" | "diff", string] =>
  /github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(v)
    ? ["prUrl", "Pull request"]
    : /github\.com\/.+\/blob\//.test(v)
      ? ["fileUrl", "File"]
      : ["diff", "Raw diff"];
