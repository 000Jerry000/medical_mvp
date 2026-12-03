/**
 * URL に埋め込むランダムトークンの生成とハッシュ化。
 * DB にはハッシュのみを保存し、平文が漏れても DB からは URL を復元できないようにする。
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** 256 bit のランダム値（base64url, 43 文字） */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** トークンとして妥当な文字列か（DB 照会前の早期拒否） */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{20,128}$/.test(token);
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}
