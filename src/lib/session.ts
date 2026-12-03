import "server-only";
import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import type { Role } from "./constants";

const COOKIE = "sc_session";
const MAX_AGE_SEC = 60 * 60 * 8; // 管理者: 8時間
const EMPLOYEE_MAX_AGE_SEC = 60 * 60 * 2; // 受検者（個人専用 URL 経由）: 2時間。切れたら URL を開き直す

/** lid = 受検者が入室に使った個人専用 URL（ExamLink）の ID */
export type SessionPayload = { userId: string; role: Role; lid?: string };

function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set (>=32 chars)");
  return new TextEncoder().encode(secret);
}

export async function createSession(payload: SessionPayload) {
  const maxAge = payload.role === "EMPLOYEE" ? EMPLOYEE_MAX_AGE_SEC : MAX_AGE_SEC;
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${maxAge}s`)
    .sign(key());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge,
  });
}

export async function readSession(): Promise<SessionPayload | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return { userId: String(payload.userId), role: payload.role as Role, lid: payload.lid ? String(payload.lid) : undefined };
  } catch {
    return null;
  }
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}
