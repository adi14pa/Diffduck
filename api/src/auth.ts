import crypto from "crypto";
import jwt from "jsonwebtoken";
import { NextFunction, Request, Response, Router } from "express";
import { z } from "zod";
import { createUser, findUserByEmail } from "./db";

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16)
    throw new Error("Set JWT_SECRET (16+ random characters) in api/.env");
  return s;
};
export const checkAuthConfig = secret;

export const hash = (pw: string) => {
  const salt = crypto.randomBytes(16);
  return `${salt.toString("hex")}:${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
};
export const verify = (pw: string, stored: string) => {
  const [s, h] = stored.split(":");
  return crypto.timingSafeEqual(
    crypto.scryptSync(pw, Buffer.from(s, "hex"), 64),
    Buffer.from(h, "hex"),
  );
};
export const sign = (u: { id: number; email: string }) =>
  jwt.sign({ sub: u.id, email: u.email }, secret(), { expiresIn: "7d" });

export interface AuthedRequest extends Request {
  user?: { id: number; email: string };
}
export function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) {
  try {
    const p = jwt.verify(
      (req.headers.authorization || "").replace(/^Bearer /, ""),
      secret(),
    ) as any;
    req.user = { id: Number(p.sub), email: p.email };
    next();
  } catch {
    res.status(401).json({ error: "Please sign in" });
  }
}

const Creds = z.object({
  email: z
    .string()
    .email()
    .max(200)
    .transform((s) => s.toLowerCase()),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(200),
});
export const authRouter = Router();
authRouter.post("/register", async (req, res, next) => {
  try {
    const { email, password } = Creds.parse(req.body);
    if (await findUserByEmail(email))
      return res.status(409).json({ error: "Email already registered" });
    const u = await createUser(email, hash(password));
    res
      .status(201)
      .json({ token: sign(u), user: { id: u.id, email: u.email } });
  } catch (e) {
    next(e);
  }
});
authRouter.post("/login", async (req, res, next) => {
  try {
    const { email, password } = Creds.parse(req.body);
    const u = await findUserByEmail(email);
    if (!u || !verify(password, u.password_hash))
      return res.status(401).json({ error: "Invalid email or password" });
    res.json({ token: sign(u), user: { id: u.id, email: u.email } });
  } catch (e) {
    next(e);
  }
});
authRouter.get("/me", requireAuth, (req, res) =>
  res.json({ user: (req as AuthedRequest).user }),
);
