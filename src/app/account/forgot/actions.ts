"use server";

import { after } from "next/server";
import { z } from "zod";
import { requestPasswordReset } from "@/server/accounts";

type State = { ok?: boolean; error?: string; message?: string };

export async function forgotPassword(_: State, fd: FormData): Promise<State> {
  const parsed = z.email().safeParse(String(fd.get("email") ?? "").trim());
  if (!parsed.success) return { error: "メールアドレスの形式が正しくありません" };
  after(async () => {
    try {
      await requestPasswordReset(parsed.data);
    } catch (e) {
      console.error("[forgot] failed", e);
    }
  });
  return { ok: true, message: "ご入力のアドレスが管理者アカウントとして登録されている場合、再設定用のURLを送信しました（1時間有効）。" };
}
