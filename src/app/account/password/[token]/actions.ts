"use server";

import { redirect } from "next/navigation";
import { consumePasswordToken } from "@/server/accounts";

type State = { ok?: boolean; error?: string; message?: string };

export async function setPassword(token: string, _: State, fd: FormData): Promise<State> {
  const password = String(fd.get("password") ?? "");
  if (password !== String(fd.get("confirm") ?? "")) return { error: "確認用のパスワードが一致しません" };
  const res = await consumePasswordToken(token, password);
  if (!res.ok) return { error: res.error };
  redirect("/login?password=updated");
}
