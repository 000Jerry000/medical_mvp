"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { selfServiceResend } from "@/server/links";

type State = { ok?: boolean; error?: string; message?: string };

// IP 単位の簡易レート制限（本番の複数台構成では Redis / WAF のレート制限に置き換える）
const hits = new Map<string, number[]>();
function allow(ip: string, limit = 10, windowMs = 10 * 60_000) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= limit) return false;
  list.push(now);
  hits.set(ip, list);
  return true;
}

const GENERIC_MESSAGE =
  "ご入力のメールアドレスが受検者として登録されている場合、個人専用URLを送信しました。数分たっても届かない場合は、迷惑メールフォルダをご確認のうえ、お勤め先のご担当者にお問い合わせください。";

export async function requestResend(_: State, fd: FormData): Promise<State> {
  const parsed = z.email().safeParse(String(fd.get("email") ?? "").trim());
  if (!parsed.success) return { error: "メールアドレスの形式が正しくありません" };
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  if (!allow(ip)) return { error: "短時間に多くの送信がありました。しばらくしてからお試しください。" };
  // 登録の有無で応答時間が変わらないよう、送信処理は応答後に行う
  after(async () => {
    try {
      await selfServiceResend(parsed.data);
    } catch (e) {
      console.error("[resend] failed", e);
    }
  });
  return { ok: true, message: GENERIC_MESSAGE };
}
