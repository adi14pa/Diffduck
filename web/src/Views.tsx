import { CSSProperties, useState } from "react";
import { api, jsonPost, Result, Sev, SEV } from "./api";

const cv = (c: string, d = 0) =>
  ({ "--c": `var(--${c})`, animationDelay: `${d}ms` }) as CSSProperties;

export function Findings({ r, say }: { r: Result; say: (m: string) => void }) {
  const [f, setF] = useState<"all" | Sev>("all");
  const all = r.findings ?? [],
    shown = all.filter((x) => f === "all" || x.severity === f);
  const publish = async () => {
    try {
      const p = await api<{ posted: number }>(
        "/api/post-review",
        jsonPost({ prUrl: r.prUrl, headSha: r.headSha, findings: all }),
      );
      say(`Posted ${p.posted} comments`);
    } catch (e) {
      say((e as Error).message);
    }
  };
  return (
    <>
      <div className="chips">
        <button
          className={"chip" + (f === "all" ? " on" : "")}
          onClick={() => setF("all")}
        >
          All {all.length}
        </button>
        {SEV.map((s) => (
          <button
            key={s}
            className={"chip" + (f === s ? " on" : "")}
            onClick={() => setF(s)}
          >
            <span className="dot" style={{ background: `var(--${s})` }} />
            {s} {all.filter((x) => x.severity === s).length}
          </button>
        ))}
      </div>
      {shown.length ? (
        shown.map((x, i) => (
          <div key={i} className="card" style={cv(x.severity, i * 40)}>
            <h3>
              <span className="tag">{x.severity}</span>
              {x.title}
            </h3>
            <div style={{ margin: "6px 0" }}>
              <span className="loc">
                {x.file}:{x.line}
              </span>{" "}
              <span className="hint">{x.category}</span>
            </div>
            <p style={{ margin: "8px 0" }}>{x.message}</p>
            {x.suggestion && (
              <div className="fix">
                <span>💡 {x.suggestion}</span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(x.suggestion!);
                    say("Copied");
                  }}
                >
                  Copy
                </button>
              </div>
            )}
          </div>
        ))
      ) : (
        <div className="empty">🎉 Nothing found here. Clean code!</div>
      )}
      {r.prUrl && r.headSha && all.length > 0 && (
        <button className="go" onClick={publish}>
          Post {all.length} comments to GitHub
        </button>
      )}
    </>
  );
}

export function Explain({ r }: { r: Result }) {
  const e = r.explanation;
  if (!e) return null;
  const list = (a?: string[]) => (
    <ul>
      {(a ?? []).map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
  return (
    <>
      <div className="card" style={cv("ac")}>
        <h3>Summary</h3>
        <p>{e.summary}</p>
      </div>
      <div className="grid">
        <div className="card" style={cv("ac2")}>
          <h3>What changed</h3>
          {(e.changes ?? []).map((c, i) => (
            <p key={i}>
              <b>{c.area}</b>
              <br />
              {c.description}
            </p>
          ))}
        </div>
        <div className="card" style={cv("high")}>
          <h3>Risks</h3>
          {list(e.risks)}
        </div>
        <div className="card" style={cv("medium")}>
          <h3>Review focus</h3>
          {list(e.reviewFocus)}
        </div>
        <div className="card" style={cv("low")}>
          <h3>Testing notes</h3>
          {list(e.testingNotes)}
        </div>
      </div>
    </>
  );
}
