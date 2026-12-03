// 外部連携 API・決済 Webhook の結合テスト（起動中のサーバーに対して実行）
//   サーバーは STRIPE_WEBHOOK_SECRET=whsec_e2e_secret で起動しておく（README「E2E テスト」参照）
//   MAIL_OUTBOX_DIR=<dir> npm run e2e:api
import { createHash, createHmac, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { PrismaClient } = require(path.join(process.cwd(), "node_modules/@prisma/client"));
const prisma = new PrismaClient();

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const STRIPE_SECRET = process.env.STRIPE_WEBHOOK_SECRET ?? "whsec_e2e_secret";
const OUTBOX = process.env.MAIL_OUTBOX_DIR;

const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`);
};

// テスト用 API キーを DB に直接作成（本番は管理画面「外部連携」で発行）
const plain = `sck_${randomBytes(32).toString("base64url")}`;
await prisma.apiKey.create({ data: { name: "e2e", prefix: plain.slice(0, 12), keyHash: createHash("sha256").update(plain).digest("hex") } });

async function api(method, p, body, headers = {}) {
  const res = await fetch(BASE + p, {
    method,
    headers: { Authorization: `Bearer ${plain}`, "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json, headers: res.headers };
}

async function stripe(event, secret = STRIPE_SECRET) {
  const payload = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const res = await fetch(`${BASE}/api/webhooks/stripe`, { method: "POST", headers: { "Content-Type": "application/json", "Stripe-Signature": `t=${t},v1=${sig}` }, body: payload });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const uniq = Date.now();
try {
  // ---------- 認証 ----------
  const unauth = await fetch(`${BASE}/api/v1/companies`, { headers: { Authorization: "Bearer sck_invalid" } });
  check("API rejects invalid key (401)", unauth.status === 401);

  // ---------- 企業の発行（冪等） ----------
  const body = {
    name: `E2E 株式会社 ${uniq}`,
    plan: "LIGHT",
    contact: { name: "API 担当", email: `api.contact.${uniq}@demo.jp` },
    implementerEmail: "doctor@demo.jp",
  };
  const c1 = await api("POST", "/api/v1/companies", body, { "Idempotency-Key": `prov-${uniq}` });
  check("POST /companies provisions company (201)", c1.status === 201 && c1.json?.data?.contract?.seatLimit === 20, JSON.stringify(c1.json?.data?.contract));
  const c2 = await api("POST", "/api/v1/companies", body, { "Idempotency-Key": `prov-${uniq}` });
  check("same Idempotency-Key returns the same company (no duplicate)", c2.json?.data?.id === c1.json?.data?.id && c2.headers.get("idempotent-replayed") === "true");
  const companyId = c1.json.data.id;
  const bad = await api("POST", "/api/v1/companies", { name: "" });
  check("validation error → 422 with issues", bad.status === 422 && Array.isArray(bad.json?.error?.issues));

  if (OUTBOX) {
    const f = fs.readdirSync(OUTBOX).find((x) => x.includes(`api.contact.${uniq}`));
    check("contact receives account-setup mail", !!f && fs.readFileSync(path.join(OUTBOX, f), "utf8").includes("/account/password/"));
  }

  // ---------- 契約・人数枠 ----------
  const patch = await api("PATCH", `/api/v1/companies/${companyId}/contract`, { seatLimit: 2, contractStatus: "TRIAL" });
  check("PATCH contract (seat limit / status)", patch.status === 200 && patch.json?.data?.contract?.seatLimit === 2 && patch.json?.data?.contract?.status === "TRIAL");
  const emps = await api("POST", `/api/v1/companies/${companyId}/employees`, {
    employees: [0, 1, 2].map((i) => ({ employeeNo: `A${i}`, name: `API 花子${i}`, email: `api.emp.${i}.${uniq}@demo.jp`, sex: "FEMALE", department: "本社" })),
  });
  check("seat limit enforced via API (2 created, 1 rejected)", emps.json?.created === 2 && emps.json?.errors?.length === 1, JSON.stringify(emps.json));

  // ---------- 実施回の作成 + 即時案内 ----------
  const today = new Date();
  const camp = await api("POST", `/api/v1/companies/${companyId}/campaigns`, {
    name: "API 実施回",
    questionnaire: "BJSQ57",
    startsAt: new Date(today.getTime() - 3600_000).toISOString(),
    endsAt: new Date(today.getTime() + 14 * 86400_000).toISOString(),
    sendInvitationsNow: true,
  });
  check("POST campaigns with sendInvitationsNow sends invitations", camp.status === 201 && camp.json?.mail?.sent === 2, JSON.stringify(camp.json?.mail));
  const job = await api("POST", "/api/v1/jobs/dispatch");
  check("dispatch job does not re-send already invited campaigns", job.status === 200 && !job.json.invitations.some((i) => i.campaignId === camp.json?.data?.id));

  const detail = await api("GET", `/api/v1/companies/${companyId}`);
  const raw = JSON.stringify(detail.json);
  check("GET company returns aggregates only (no results / answers / URLs)", detail.status === 200 && !/isHighStress|answers|resultEnc|tokenEnc|\/t\//.test(raw));

  // ---------- Stripe Webhook ----------
  const subId = `sub_e2e_${uniq}`;
  const evt = {
    id: `evt_e2e_${uniq}`,
    type: "checkout.session.completed",
    data: { object: { id: "cs_test", customer: `cus_${uniq}`, subscription: subId, customer_details: { email: `stripe.${uniq}@demo.jp`, name: "決済 太郎" }, metadata: { company_name: `決済経由 株式会社 ${uniq}`, contact_name: "決済 太郎", plan: "STANDARD", seats: "30" } } },
  };
  const w1 = await stripe(evt);
  check("Stripe checkout.session.completed → company auto-provisioned", w1.status === 200 && w1.json?.status === "PROCESSED", JSON.stringify(w1.json));
  const w2 = await stripe(evt);
  check("Stripe event replay is ignored (idempotent)", w2.json?.duplicate === true);
  const w3 = await stripe(evt, "whsec_wrong");
  check("Stripe webhook with bad signature → 400", w3.status === 400);
  const company = await prisma.company.findUnique({ where: { billingSubscriptionId: subId } });
  check("provisioned via webhook: STRIPE / ACTIVE / 30 seats", company?.billingMethod === "STRIPE" && company?.contractStatus === "ACTIVE" && company?.seatLimit === 30 && company?.provisionedBy === "WEBHOOK");
  await stripe({ id: `evt_pf_${uniq}`, type: "invoice.payment_failed", data: { object: { subscription: subId } } });
  check("invoice.payment_failed → PAST_DUE", (await prisma.company.findUnique({ where: { id: company.id } })).contractStatus === "PAST_DUE");
  await stripe({ id: `evt_del_${uniq}`, type: "customer.subscription.deleted", data: { object: { id: subId, status: "canceled" } } });
  check("customer.subscription.deleted → CANCELED", (await prisma.company.findUnique({ where: { id: company.id } })).contractStatus === "CANCELED");
} catch (e) {
  check("script error", false, e.stack);
} finally {
  await prisma.$disconnect();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
