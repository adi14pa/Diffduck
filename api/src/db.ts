import { Pool } from "pg";
import type { Usage } from "./usage";
export const pool = new Pool({ connectionString: process.env.DATABASE_URL || "postgres://postgres:postgres@localhost:5432/diffduck" });

export async function initDb() {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS users(id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now())",
    );
    await pool.query(`ALTER TABLE reviews ADD COLUMN IF NOT EXISTS user_id INT, ADD COLUMN IF NOT EXISTS input_tokens INT DEFAULT 0,
    ADD COLUMN IF NOT EXISTS output_tokens INT DEFAULT 0, ADD COLUMN IF NOT EXISTS cost_usd NUMERIC(12,6) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS llm_calls INT DEFAULT 0, ADD COLUMN IF NOT EXISTS duration_ms INT DEFAULT 0`);
}
export async function saveReview(r: {
  userId: number;
  mode: string;
  source: string;
  title: string;
  headSha: string;
  result: any;
  cached: boolean;
  usage: Usage;
}) {
  const { rows } = await pool.query(
    `INSERT INTO reviews(user_id,mode,source,title,head_sha,result,finding_count,cached,input_tokens,output_tokens,cost_usd,llm_calls,duration_ms)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [
      r.userId,
      r.mode,
      r.source,
      r.title,
      r.headSha,
      r.result,
      r.result.findings?.length ?? null,
      r.cached,
      r.usage.inputTokens,
      r.usage.outputTokens,
      r.usage.costUsd,
      r.usage.calls,
      r.usage.durationMs,
    ],
  );
  return rows[0].id as number;
}
export const listReviews = async (userId: number) =>
  (
    await pool.query(
      "SELECT id,mode,source,title,finding_count AS count,cached,cost_usd::float AS cost,created_at AS at FROM reviews WHERE user_id=$1 ORDER BY id DESC LIMIT 30",
      [userId],
    )
  ).rows;
export const getReview = async (id: number, userId: number) =>
  (
    await pool.query("SELECT * FROM reviews WHERE id=$1 AND user_id=$2", [
      id,
      userId,
    ])
  ).rows[0];
export const usageSummary = async (userId: number) =>
  (
    await pool.query(
      `SELECT count(*)::int reviews, coalesce(sum(input_tokens+output_tokens),0)::int tokens, coalesce(sum(cost_usd),0)::float cost,
     coalesce(round(avg(duration_ms)),0)::int avg_ms, coalesce(sum(cached::int),0)::int cache_hits FROM reviews WHERE user_id=$1`,
      [userId],
    )
  ).rows[0];
export const createUser = async (email: string, hash: string) =>
  (
    await pool.query(
      "INSERT INTO users(email,password_hash) VALUES($1,$2) RETURNING id,email",
      [email, hash],
    )
  ).rows[0];
export const findUserByEmail = async (email: string) =>
  (await pool.query("SELECT * FROM users WHERE email=$1", [email])).rows[0];

export async function cacheGet(key: string) {
  const { rows } = await pool.query("SELECT result FROM review_cache WHERE key=$1 AND created_at > now() - interval '1 day'", [key]);
  return rows[0]?.result ?? null;
}
export const cacheSet = (key: string, result: any) => pool.query(
  "INSERT INTO review_cache(key,result) VALUES($1,$2) ON CONFLICT (key) DO UPDATE SET result=$2, created_at=now()", [key, result]);
