import { useState } from "react";
import { api, jsonPost, setToken } from "./api";

export default function Auth({
  onAuthed,
}: {
  onAuthed: (email: string) => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [err, setErr] = useState(""),
    [busy, setBusy] = useState(false);

  async function submit() {
    setBusy(true);
    setErr("");
    try {
      const r = await api<{ token: string; user: { email: string } }>(
        `/api/auth/${mode}`,
        jsonPost({ email, password }),
      );
      setToken(r.token);
      onAuthed(r.user.email);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <div className="auth">
      <div className="box">
        <div className="logo">
          <i>🦆</i>DiffDuck
        </div>
        <h2 style={{ margin: "0 0 4px" }}>
          {mode === "login" ? "Welcome back" : "Create your account"}
        </h2>
        <p className="sub" style={{ margin: "0 0 12px" }}>
          Your reviews and usage are private to your account.
        </p>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          type="password"
          placeholder="Password (8+ characters)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
        {err && <div className="err">{err}</div>}
        <button className="go" disabled={busy} onClick={submit}>
          {mode === "login" ? "Sign in" : "Sign up"}
        </button>
        <p className="hint" style={{ textAlign: "center" }}>
          {mode === "login" ? "New here? " : "Already registered? "}
          <span
            className="linkbtn"
            onClick={() => {
              setMode(mode === "login" ? "register" : "login");
              setErr("");
            }}
          >
            {mode === "login" ? "Create an account" : "Sign in"}
          </span>
        </p>
      </div>
    </div>
  );
}
