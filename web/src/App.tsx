import { useCallback, useEffect, useState } from "react";
import "./styles.css";
import {
  api,
  detect,
  getToken,
  HistoryItem,
  JobState,
  jsonPost,
  Result,
  setToken,
  UsageSummary,
} from "./api";
import { Explain, Findings } from "./Views";
import Auth from "./auth";

function Main({ email, onLogout }: { email: string; onLogout: () => void }) {
  const [mode, setMode] = useState<"review" | "explain">("review");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<{ pct: number; stage: string } | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [hist, setHist] = useState<HistoryItem[]>([]);
  const [sum, setSum] = useState<UsageSummary | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [toast, setToast] = useState("");
  const say = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 2800);
  }, []);
  const loadHist = useCallback(() => {
    api<HistoryItem[]>("/api/history")
      .then(setHist)
      .catch(() => {});
    api<UsageSummary>("/api/usage")
      .then(setSum)
      .catch(() => {});
  }, []);
  useEffect(loadHist, [loadHist]);

  async function run() {
    const v = text.trim();
    if (!v) return say("Paste a PR link, file link, or diff");
    setBusy(true);
    setRes(null);
    setActive(null);
    setProg({ pct: 2, stage: "Queued" });
    try {
      const { id } = await api<{ id: string }>(
        "/api/jobs",
        jsonPost({ mode, [detect(v)[0]]: v }),
      );
      for (;;) {
        const j = await api<JobState>("/api/jobs/" + id);
        if (j.state === "completed") {
          setProg({ pct: 100, stage: "Done" });
          setRes(j.result!);
          break;
        }
        if (j.state === "failed") throw new Error(j.error || "Job failed");
        if (j.progress?.pct != null) setProg(j.progress);
        await new Promise((r) => setTimeout(r, 700));
      }
      loadHist();
    } catch (e) {
      say((e as Error).message);
    }
    setBusy(false);
    setTimeout(() => setProg(null), 900);
  }

  async function open(id: number) {
    try {
      setRes(await api<Result>("/api/reviews/" + id));
      setActive(id);
    } catch (e) {
      say((e as Error).message);
    }
  }

  const u = res?.usage;
  return (
    <div className="app">
      <aside>
        <div className="logo">
          <i>🦆</i>DiffDuck
        </div>
        <div
          className="hint"
          style={{ margin: "-10px 6px 12px", wordBreak: "break-all" }}
        >
          {email} ·{" "}
          <span className="linkbtn" onClick={onLogout}>
            Sign out
          </span>
        </div>
        {sum && (
          <div className="usage">
            Your usage
            <br />
            <b>${sum.cost.toFixed(4)}</b> · {sum.reviews} reviews ·{" "}
            {sum.tokens.toLocaleString()} tokens
            <br />
            {sum.cache_hits} cache hits · avg {(sum.avg_ms / 1000).toFixed(1)}s
          </div>
        )}
        <h4>Recent</h4>
        {hist.length ? (
          hist.map((h) => (
            <div
              key={h.id}
              className={"h" + (active === h.id ? " on" : "")}
              onClick={() => open(h.id)}
            >
              <b>{h.title || h.source}</b>
              <span>
                {h.mode}
                {h.count != null ? ` · ${h.count} findings` : ""}
                {h.cost ? ` · $${h.cost.toFixed(4)}` : ""}
              </span>
            </div>
          ))
        ) : (
          <div className="hint" style={{ padding: 6 }}>
            No reviews yet
          </div>
        )}
      </aside>
      <main>
        <h1>
          Ship safer code with <em>AI review</em>
        </h1>
        <p className="sub">
          Paste a GitHub PR link, a file link, or a raw diff. Reviews run in the
          background and are saved to your history.
        </p>
        <div className="box">
          <div className="seg">
            <button
              className={mode === "review" ? "on" : ""}
              onClick={() => setMode("review")}
            >
              🔍 Review
            </button>
            <button
              className={mode === "explain" ? "on" : ""}
              onClick={() => setMode("explain")}
            >
              📖 Explain
            </button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") run();
            }}
            placeholder={
              "https://github.com/owner/repo/pull/42\nhttps://github.com/owner/repo/blob/main/src/app.ts\n…or paste a git diff"
            }
          />
          <div className="row">
            <span className="hint">
              {text.trim()
                ? "Detected: " + detect(text.trim())[1]
                : "Waiting for input…"}
            </span>
            <button className="go" disabled={busy} onClick={run}>
              Analyze ⌘↵
            </button>
          </div>
          {prog && (
            <div className="prog">
              <div className="track">
                <div className="fill" style={{ width: prog.pct + "%" }} />
              </div>
              <div className="hint" style={{ marginTop: 8 }}>
                {prog.stage}
              </div>
            </div>
          )}
        </div>
        {res && (
          <>
            <div className="meta">
              <b>{res.title || res.source}</b>
              <span className="pill">{res.mode}</span>
              {res.cached ? (
                <span className="pill">⚡ served from cache · $0.0000</span>
              ) : (
                u && (
                  <span className="pill">
                    {(u.inputTokens + u.outputTokens).toLocaleString()} tokens ·
                    ${u.costUsd.toFixed(4)}
                    {u.unpriced?.length
                      ? " + unpriced: " + u.unpriced.join(", ")
                      : ""}{" "}
                    · {u.calls} LLM calls · {(u.durationMs / 1000).toFixed(1)}s
                  </span>
                )
              )}
            </div>
            {res.mode === "explain" ? (
              <Explain r={res} />
            ) : (
              <Findings r={res} say={say} />
            )}
          </>
        )}
      </main>
      <div id="toast" className={toast ? "show" : ""}>
        {toast}
      </div>
    </div>
  );
}

export default function App() {
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const out = () => {
      setToken(null);
      setEmail(null);
    };
    window.addEventListener("diffduck-logout", out);
    if (getToken())
      api<{ user: { email: string } }>("/api/auth/me")
        .then((r) => setEmail(r.user.email))
        .catch(out)
        .finally(() => setReady(true));
    else setReady(true);
    return () => window.removeEventListener("diffduck-logout", out);
  }, []);
  if (!ready) return null;
  return email ? (
    <Main
      email={email}
      onLogout={() => {
        setToken(null);
        setEmail(null);
      }}
    />
  ) : (
    <Auth onAuthed={setEmail} />
  );
}
