// E2E テスト（実ブラウザで全ロールの操作と権限境界を検証）
//   1. npm run db:seed && npm run build && npx next start -H 127.0.0.1 -p 3100
//   2. npm run e2e        （CHROME_PATH で Chrome の場所を指定可能。既定: /usr/bin/google-chrome）
// テストはデータを変更するため、再実行前に npm run db:seed で初期化すること。
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const DIR = path.dirname(new URL(import.meta.url).pathname);
const SHOTS = path.join(DIR, "shots");
import { execFileSync } from "node:child_process";
fs.writeFileSync(path.join(DIR, "ids.json"), execFileSync("node", [path.join(DIR, "ids.cjs")], { encoding: "utf8" }));
fs.mkdirSync(SHOTS, { recursive: true });
const ids = JSON.parse(fs.readFileSync(path.join(DIR, "ids.json"), "utf8"));

const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok, info });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`);
};

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  headless: true,
  args: ["--no-sandbox", "--lang=ja-JP"],
});

async function newPage(mobile = false) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport(mobile ? { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { width: 1366, height: 900 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && !/404|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  page.errors = errors;
  return page;
}

async function login(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', "demo1234");
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click('button[type="submit"]')]);
}
const text = (page) => page.evaluate(() => document.body.innerText);
const shot = (page, name, full = true) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: full });
async function status(page, url) {
  const r = await page.goto(BASE + url, { waitUntil: "networkidle0" });
  return { code: r.status(), url: page.url(), body: await text(page) };
}

try {
  // ---------- login ----------
  {
    const p = await newPage();
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
    await shot(p, "01-login");
    await p.type('input[name="email"]', "doctor@demo.jp");
    await p.type('input[name="password"]', "wrong-password");
    await p.click('button[type="submit"]');
    await p.waitForSelector('[role="alert"]');
    check("wrong password rejected", (await text(p)).includes("正しくありません"));
    const r = await status(p, "/implementer");
    check("unauthenticated redirect to /login", r.url.endsWith("/login"));
  }

  // ---------- employee: answer full questionnaire (mobile) ----------
  {
    const p = await newPage(true);
    await login(p, "emp.sakura.001@demo.jp");
    await shot(p, "02-employee-home-mobile");
    check("employee home shows not-started", (await text(p)).includes("受検をはじめる"));
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("受検をはじめる")).click())]);
    await shot(p, "03-questionnaire-mobile", false);
    // Next with missing answers should be blocked
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "次へ").click());
    await new Promise((r) => setTimeout(r, 300));
    check("cannot advance with unanswered items", (await text(p)).includes("回答してください"));
    // answer every page: pick option deterministic per item
    for (let pageNo = 0; pageNo < 10; pageNo++) {
      await p.evaluate(() => {
        document.querySelectorAll("fieldset").forEach((fs, i) => {
          const labels = fs.querySelectorAll("label");
          labels[(i * 7 + 1) % 4].click();
        });
      });
      await new Promise((r) => setTimeout(r, 150));
      const isLast = await p.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("回答を送信する")));
      if (isLast) break;
      await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "次へ").click());
      await new Promise((r) => setTimeout(r, 300));
    }
    // autosave should have happened
    await new Promise((r) => setTimeout(r, 1800));
    check("autosave indicator shown", (await text(p)).includes("自動保存しました"));
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("回答を送信する")).click());
    await p.waitForSelector('[role="dialog"]');
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.includes("送信する")).click())]);
    const body = await text(p);
    check("submit → result page", p.url().includes("/employee/result/") && body.includes("判定結果"), p.url());
    check("result shows profile charts", (await p.$$("svg[role=img]")).length >= 3);
    await shot(p, "04-result-mobile");
    check("no client errors (employee flow)", p.errors.length === 0, p.errors.join(" | "));
  }

  // ---------- employee: resume in-progress ----------
  {
    const p = await newPage();
    await login(p, "emp.sakura.002@demo.jp");
    check("in-progress shows 続きから", (await text(p)).includes("続きから回答する"));
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("続きから")).click())]);
    const body = await text(p);
    check("resume restores saved answers (24/57)", body.includes("24 / 57"), body.match(/\d+ \/ 57 問/)?.[0]);
    await shot(p, "05-questionnaire-resume", false);
  }

  // ---------- employee: high stress, interview request ----------
  {
    const p = await newPage();
    await login(p, "emp.sakura.003@demo.jp");
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("結果を見る")).click())]);

    let body = await text(p);
    check("high-stress result & interview guidance shown", body.includes("高ストレス者に該当します") && body.includes("面接指導"));
    await shot(p, "06-result-high-stress");
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("面接指導を申し出る")).click());
    await p.waitForFunction(() => document.body.innerText.includes("同意したものとみなされます"));
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "申し出る").click());
    await p.waitForFunction(() => document.body.innerText.includes("お申し出いただきました"), { timeout: 10000 });
    check("interview request recorded", true);
    // other employee's result must 404
    const r = await status(p, `/employee/result/${ids.noConsent}`);
    check("employee cannot view another employee's result", r.body.includes("404") || r.code === 404, `code ${r.code}`);
  }

  // ---------- implementer ----------
  {
    const p = await newPage();
    await login(p, "doctor@demo.jp");
    await shot(p, "07-implementer-dashboard");
    check("implementer dashboard", (await text(p)).includes("担当事業場"));
    await status(p, `/implementer/companies/${ids.companies["sakura-tech"]}?filter=high`);
    await shot(p, "08-implementer-high-list");
    check("implementer sees high-stress list", (await text(p)).includes("高ストレス"));
    const r = await status(p, `/implementer/responses/${ids.noConsent}`);
    check("implementer can view non-consented result", r.code === 200 && r.body.includes("ストレスプロフィール"));
    await p.type('textarea[name="body"]', "E2E テスト: 本人へ電話連絡。");
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("メモを追加")).click());
    await p.waitForFunction(() => document.body.innerText.includes("対応メモを記録しました"), { timeout: 10000 });
    check("implementer adds follow-up note", (await text(p)).includes("E2E テスト"));
    await shot(p, "09-implementer-detail");
    await status(p, "/implementer/high-stress");
    check("high-stress list includes requested interview", (await text(p)).includes("本人申出あり"));
    await status(p, `/implementer/companies/${ids.companies["sakura-tech"]}/analysis`);
    const ab = await text(p);
    check("group analysis renders judgment chart", ab.includes("総合健康リスク") && ab.includes("量－コントロール判定図"));
    await shot(p, "10-analysis-sakura");
    await status(p, `/implementer/companies/${ids.companies["midori-foods"]}/analysis`);
    const mb = await text(p);
    check("80-item analysis shows new scales + suppression of <10 depts", mb.includes("ワーク・エンゲイジメント") && mb.includes("10人未満"));
    await shot(p, "11-analysis-midori-80");
    const c = await status(p, `/implementer/companies/${ids.companies["aoba-care"]}`);
    check("implementer cannot access unassigned tenant", c.body.includes("404"), `code ${c.code}`);
    const csv = await p.evaluate(async (u) => (await fetch(u)).text(), `/api/companies/${ids.companies["sakura-tech"]}/results-csv`);
    check("implementer results CSV", csv.includes("社員番号") && csv.includes("高ストレス"));
    check("no client errors (implementer)", p.errors.length === 0, p.errors.join(" | "));
  }

  // ---------- staff (社労士) ----------
  {
    const p = await newPage();
    await login(p, "sharoushi@demo.jp");
    await shot(p, "12-staff-home");
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}`);
    const body = await text(p);
    check("staff sees submission status", body.includes("受検状況") && body.includes("済"));
    await shot(p, "13-staff-company");
    const nc = await status(p, `/staff/responses/${ids.noConsent}`);
    check("staff CANNOT view non-consented result", nc.body.includes("404"), `code ${nc.code}`);
    const ok = await status(p, `/staff/responses/${ids.consent}`);
    check("staff CAN view consented result", ok.body.includes("本人同意により提供"));
    const imp = await status(p, `/implementer/responses/${ids.noConsent}`);
    check("staff blocked from implementer pages", imp.url.includes("/forbidden"));
    const other = await status(p, `/staff/companies/${ids.companies["aoba-care"]}`);
    check("staff cannot access other tenant", other.body.includes("404"));
    const csvDenied = await p.evaluate(async (u) => (await fetch(u)).status, `/api/companies/${ids.companies["sakura-tech"]}/results-csv`);
    check("staff denied individual results CSV", csvDenied === 404, `status ${csvDenied}`);
    const gcsv = await p.evaluate(async (u) => (await fetch(u)).text(), `/api/companies/${ids.companies["sakura-tech"]}/group-csv`);
    check("staff group CSV export", gcsv.includes("総合健康リスク"));
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}`);
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("に送信")).click());
    await p.waitForFunction(() => document.body.innerText.includes("リマインドを送信しました"), { timeout: 10000 });
    check("staff sends reminders", true);
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}/analysis?dept=${encodeURIComponent("開発部")}`);
    check("department drill-down", (await text(p)).includes("開発部"));
    await shot(p, "14-staff-analysis-dept");
  }

  // ---------- small company (<10) ----------
  {
    const p = await newPage();
    await login(p, "hr@hikari.demo.jp");
    await status(p, `/staff/companies/${ids.companies["hikari-design"]}/analysis`);
    check("company with <10 respondents is suppressed", (await text(p)).includes("集団分析結果を表示できません"));
    await shot(p, "15-analysis-suppressed");
  }

  // ---------- system admin ----------
  {
    const p = await newPage();
    await login(p, "admin@demo.jp");
    await shot(p, "16-admin-companies");
    const r = await status(p, `/implementer/responses/${ids.noConsent}`);
    check("admin blocked from individual results", r.url.includes("/forbidden"));
    await status(p, `/admin/companies/${ids.companies["sakura-tech"]}`);
    check("admin company page has no results", !(await text(p)).includes("高ストレス者に該当"));
    await shot(p, "17-admin-company");
    await status(p, "/admin/accounts");
    await p.select('select[name="role"]', "IMPLEMENTER");
    await p.select('select[name="qualification"]', "保健師");
    await p.type('input[name="name"]', "E2E 保健師");
    await p.type('input[name="email"]', `e2e-${Date.now()}@demo.jp`);
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.includes("発行する")).click());
    await p.waitForFunction(() => document.body.innerText.includes("初期パスワード"), { timeout: 10000 });
    check("admin issues account with temp password", true);
    await status(p, "/admin/audit");
    const a = await text(p);
    check("audit log records result views & interview request", a.includes("個人結果の閲覧") && a.includes("面接指導の申出"));
    await shot(p, "18-admin-audit");
    await status(p, "/admin/mail");
    check("mail log has reminders", (await text(p)).includes("受検リマインド"));
  }
} catch (e) {
  check("script error", false, e.stack);
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
