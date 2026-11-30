// Fake OpenAI-compatible gateway so you can test everything with zero API keys.
const http = require("http");
let mode = "ok"; // POST /mode {"mode":"ok|fail500|fail429|hang"} breaks provider "a" on demand
http.createServer((q, s) => { let b = ""; q.on("data", d => (b += d)); q.on("end", () => {
  if (q.url === "/mode" && q.method === "POST") { mode = JSON.parse(b).mode; return s.end("ok"); }
  if (!q.url.endsWith("/v1/chat/completions")) { s.statusCode = 404; return s.end(); }
  if (q.url.startsWith("/a/")) { if (mode === "fail500") { s.statusCode = 500; return s.end("boom"); } if (mode === "fail429") { s.statusCode = 429; return s.end("slow"); } if (mode === "hang") return; }
  const [sys, usr] = JSON.parse(b).messages.map(m => m.content); let out;
  if (/review verifier/.test(sys)) out = { verdicts: JSON.parse(usr).map((_, id) => ({ id, valid: true, confidence: 0.9 })) };
  else if (/senior engineer/.test(sys)) {
    const findings = []; let file = "unknown";
    for (const l of usr.split("\n")) {
      const f = l.match(/^### FILE: (.+)/); if (f) file = f[1];
      const m = l.match(/^(\d+)\| \+(.*)/); if (!m) continue; const line = +m[1], c = m[2];
      if (/eval\(/.test(c)) findings.push({ file, line, severity: "critical", category: "security", title: "Use of eval()", message: "eval runs arbitrary code and enables injection attacks.", suggestion: "Use JSON.parse or an explicit parser instead." });
      if (/(password|secret|token)\s*=\s*["']/i.test(c)) findings.push({ file, line, severity: "high", category: "security", title: "Hardcoded secret", message: "Credentials committed to source can leak.", suggestion: "Load from environment variables or a secret manager." });
      if (/console\.log/.test(c)) findings.push({ file, line, severity: "nit", category: "readability", title: "Leftover console.log", message: "Debug logging in production code.", suggestion: "Use a structured logger." });
    }
    out = { findings };
  } else out = { summary: "Mock explanation: this change updates application logic and adds input handling.",
    changes: [{ area: "Core logic", description: "Adds new handling for user input." }], risks: ["Input is not validated"],
    testingNotes: ["Add unit tests for malformed input"], reviewFocus: ["Check error handling paths"] };
  s.setHeader("content-type", "application/json");
  s.end(JSON.stringify({ id: "mock", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify(out) } }] }));
}); }).listen(process.env.PORT || 3100, () => console.log("mock LLM provider on :3100"));
