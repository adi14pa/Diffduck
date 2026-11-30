const API = "https://api.github.com";
const headers = (accept = "application/vnd.github+json") => ({
  Accept: accept, "User-Agent": "diffduck",
  ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
});

export function parsePrUrl(url: string) {
  const m = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/);
  if (!m) throw new Error("Invalid GitHub PR URL");
  return { owner: m[1], repo: m[2], number: Number(m[3]) };
}

export async function fetchPr(url: string) {
  const { owner, repo, number } = parsePrUrl(url);
  const base = `${API}/repos/${owner}/${repo}/pulls/${number}`;
  const [metaRes, diffRes] = await Promise.all([
    fetch(base, { headers: headers() }),
    fetch(base, { headers: headers("application/vnd.github.v3.diff") }),
  ]);
  if (!metaRes.ok) throw new Error(`GitHub error ${metaRes.status}`);
  const meta: any = await metaRes.json();
  return { title: meta.title as string, body: (meta.body ?? "") as string, headSha: meta.head.sha as string, diff: await diffRes.text() };
}

export async function postReview(url: string, headSha: string, summary: string,
  comments: { path: string; line: number; body: string }[]) {
  const { owner, repo, number } = parsePrUrl(url);
  const res = await fetch(`${API}/repos/${owner}/${repo}/pulls/${number}/reviews`, {
    method: "POST", headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ commit_id: headSha, body: summary, event: "COMMENT",
      comments: comments.map(c => ({ path: c.path, line: c.line, side: "RIGHT", body: c.body })) }),
  });
  if (!res.ok) throw new Error(`GitHub post failed ${res.status}: ${await res.text()}`);
  return res.json();
}

// Treat a whole file as an all-added diff so the same review pipeline works
export async function fetchFile(url: string) {
  const m = url.match(/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+?)(?:[?#].*)?$/);
  if (!m) throw new Error("Invalid GitHub file URL");
  const [, o, r, ref, p] = m;
  const res = await fetch(`https://raw.githubusercontent.com/${o}/${r}/${ref}/${p}`, { headers: headers("text/plain") });
  if (!res.ok) throw new Error(`GitHub error ${res.status}`);
  const lines = (await res.text()).split("\n");
  return { title: p, body: "", headSha: "",
    diff: `diff --git a/${p} b/${p}\n@@ -0,0 +1,${lines.length} @@\n` + lines.map(l => "+" + l).join("\n") };
}
