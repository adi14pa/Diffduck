// Needs gateway + mock provider running. Proves fallback, circuit breaker, rate limit and auth.
const GW = process.env.GW || "http://localhost:3000", MOCK = process.env.MOCK || "http://localhost:3100";
const H = k => ({ "content-type": "application/json", authorization: "Bearer " + k });
const chat = (k = "gw_live_dev") => fetch(GW + "/v1/chat/completions", { method: "POST", headers: H(k), body: JSON.stringify({ model: "demo", messages: [{ role: "system", content: "x" }, { role: "user", content: "hi" }] }) });
const mode = m => fetch(MOCK + "/mode", { method: "POST", body: JSON.stringify({ mode: m }) });
const reset = () => fetch(GW + "/admin/breakers/reset", { method: "POST", headers: H("gw_live_dev") });
let bad = 0; const check = (n, c) => { console.log(c ? "PASS" : "FAIL", n); if (!c) bad++; };

await reset(); await mode("ok");
let r = await chat();
check("healthy: primary provider serves", r.headers.get("x-gateway-provider") === "mock");
await mode("fail500"); r = await chat();
check("primary 500s -> falls back (200, provider mock2, depth 1)", r.status === 200 && r.headers.get("x-gateway-provider") === "mock2" && r.headers.get("x-gateway-fallback-depth") === "1");
for (let i = 0; i < 3; i++) await chat();
const t = Date.now(); r = await chat();
check("circuit open: failing provider skipped instantly", r.headers.get("x-gateway-provider") === "mock2" && Date.now() - t < 400);
await mode("ok"); await reset();
const codes = []; for (let i = 0; i < 10; i++) codes.push((await chat("gw_test_low")).status);
check("rate limit: 5 rpm key gets 429s", codes.filter(c => c === 429).length >= 4);
check("bad API key -> 401", (await chat("nope")).status === 401);
process.exit(bad ? 1 : 0);
