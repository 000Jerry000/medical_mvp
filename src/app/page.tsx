import { redirect } from "next/navigation";
import { readSession } from "@/lib/session";
import { ROLE_HOME } from "@/lib/constants";

export default async function Home() {
  const s = await readSession();
  redirect(s ? ROLE_HOME[s.role] : "/login");
}
