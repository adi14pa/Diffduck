// Lines ending in "// @bug <kind>" are the answer key; the harness strips the tag before the model sees the code.
export interface Case {
  id: string;
  path: string;
  code: string;
}
export const CASES: Case[] = [
  {
    id: "sqli",
    path: "src/routes/user.js",
    code: `const express = require("express");
const router = express.Router();

router.get("/user", async (req, res) => {
  const rows = await db.query("SELECT * FROM users WHERE id = " + req.query.id); // @bug sqli
  res.json(rows);
});
module.exports = router;`,
  },
  {
    id: "secret",
    path: "src/config/db.js",
    code: `const { Pool } = require("pg");
const DB_PASSWORD = "Sup3rS3cret!2024"; // @bug secret
module.exports = new Pool({ host: "db.internal", user: "app", password: DB_PASSWORD });`,
  },
  {
    id: "xss",
    path: "src/ui/profile.js",
    code: `export function showName(params) {
  const el = document.getElementById("name");
  el.innerHTML = params.get("name"); // @bug xss
}`,
  },
  {
    id: "authz",
    path: "src/routes/posts.js",
    code: `const router = require("express").Router();
router.get("/posts", requireAuth, listPosts);
router.delete("/posts/:id", async (req, res) => {
  await Post.deleteOne({ _id: req.params.id }); // @bug authz
  res.sendStatus(204);
});`,
  },
  {
    id: "traversal",
    path: "src/routes/files.js",
    code: `router.get("/download", requireAuth, (req, res) => {
  const data = fs.readFileSync("./uploads/" + req.query.name); // @bug traversal
  res.send(data);
});`,
  },
  {
    id: "missing-await",
    path: "src/services/orders.js",
    code: `async function saveOrder(order) {
  db.orders.insert(order); // @bug missing-await
  return { ok: true };
}`,
  },
  {
    id: "eval",
    path: "src/calc.js",
    code: `function calculate(req, res) {
  const result = eval(req.body.expression); // @bug eval
  res.json({ result });
}`,
  },
  {
    id: "clean-query",
    path: "src/routes/safe.js",
    code: `router.get("/user", requireAuth, async (req, res) => {
  const id = Number.parseInt(req.query.id, 10);
  if (!Number.isInteger(id)) return res.status(400).json({ error: "invalid id" });
  const { rows } = await db.query("SELECT id, name FROM users WHERE id = $1", [id]);
  res.json(rows[0] ?? null);
});`,
  },
  {
    id: "clean-util",
    path: "src/utils/math.js",
    code: `export function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}
export const average = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);`,
  },
];
