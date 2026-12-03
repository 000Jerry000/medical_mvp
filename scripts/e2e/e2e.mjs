// E2E テスト（実ブラウザで全ロールの操作・権限境界・個人専用 URL・メール再送・不達を検証）
//   1. npm run db:seed && npm run build
//   2. サーバーを E2E 用の設定で起動（README「E2E テスト」参照）
//        DEMO_MODE=true MAIL_DRIVER=log MAIL_OUTBOX_DIR=<dir> STRIPE_WEBHOOK_SECRET=whsec_e2e_secret \
//        APP_BASE_URL=http://127.0.0.1:3100 npx next start -H 127.0.0.1 -p 3100
//   3. MAIL_OUTBOX_DIR=<dir> npm run e2e   （CHROME_PATH で Chrome の場所を指定可能。既定: /usr/bin/google-chrome）
// テストはデータを変更するため、再実行前に npm run db:seed で初期化すること。
import puppeteer from "puppeteer-core";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const BASE = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3100";
const OUTBOX = process.env.MAIL_OUTBOX_DIR;
if (!OUTBOX) throw new Error("MAIL_OUTBOX_DIR を指定してください（サーバーと同じディレクトリ）");
const DIR = path.dirname(new URL(import.meta.url).pathname);
const SHOTS = path.join(DIR, "shots");
fs.writeFileSync(path.join(DIR, "ids.json"), execFileSync("node", [path.join(DIR, "ids.cjs")], { encoding: "utf8" }));
fs.mkdirSync(SHOTS, { recursive: true });
const ids = JSON.parse(fs.readFileSync(path.join(DIR, "ids.json"), "utf8"));

const results = [];
const check = (name, ok, info = "") => {
  results.push({ name, ok, info });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${info ? "  — " + info : ""}`);
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- メール送信箱（MAIL_DRIVER=log の書き出し先） ----------
const outboxFiles = () => (fs.existsSync(OUTBOX) ? fs.readdirSync(OUTBOX).sort() : []);
async function waitForMail(to, since, timeout = 10000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const hit = outboxFiles().filter((f) => !since.includes(f) && f.includes(to.replace(/[^a-zA-Z0-9@._-]/g, "_")));
    if (hit.length) return fs.readFileSync(path.join(OUTBOX, hit.at(-1)), "utf8");
    await wait(250);
  }
  return null;
}
const linkIn = (mail) => mail?.match(/https?:\/\/\S+\/t\/[A-Za-z0-9_-]{20,}/)?.[0] ?? null;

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

async function login(page, email, password = "demo1234") {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await page.type('input[name="email"]', email);
  await page.type('input[name="password"]', password);
  await Promise.all([page.waitForNavigation({ waitUntil: "networkidle0" }), page.click('button[type="submit"]')]);
}
/** デモ用カード（DEMO_MODE）から受検者の個人専用 URL を開く */
async function openAsEmployee(page, email) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle0" }),
    page.evaluate((e) => [...document.querySelectorAll("form button")].find((b) => b.textContent.includes(e)).click(), email),
  ]);
}
const text = (page) => page.evaluate(() => document.body.innerText);
const html = (page) => page.evaluate(() => document.documentElement.outerHTML);
const shot = (page, name, full = true) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: full });
async function status(page, url) {
  const r = await page.goto(BASE + url, { waitUntil: "networkidle0" });
  return { code: r.status(), url: page.url(), body: await text(page) };
}
const clickButton = (page, label) => page.evaluate((l) => [...document.querySelectorAll("button")].find((b) => b.textContent.includes(l)).click(), label);

try {
  // ---------- ログイン画面（管理者のみパスワード） ----------
  {
    const p = await newPage();
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
    await shot(p, "01-login");
    check("login page guides employees to personal URL / resend", (await text(p)).includes("案内メールを紛失した方"));
    await p.type('input[name="email"]', "doctor@demo.jp");
    await p.type('input[name="password"]', "wrong-password");
    await p.click('button[type="submit"]');
    await p.waitForSelector('[role="alert"]');
    check("wrong password rejected", (await text(p)).includes("正しくありません"));
    const r = await status(p, "/implementer");
    check("unauthenticated redirect to /login", r.url.endsWith("/login"));
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle0" });
    await p.type('input[name="email"]', "emp.sakura.001@demo.jp");
    await p.type('input[name="password"]', "demo1234");
    await p.click('button[type="submit"]');
    await p.waitForSelector('[role="alert"]');
    check("employees cannot log in with a password", p.url().endsWith("/login") && (await text(p)).includes("正しくありません"));
  }

  // ---------- 受検者: 個人専用 URL で受検（スマホ） ----------
  {
    const p = await newPage(true);
    await openAsEmployee(p, "emp.sakura.001@demo.jp");
    check("personal URL opens employee home without ID/password", p.url().endsWith("/employee"), p.url());
    check("token is not left in the address bar", !p.url().includes("/t/"));
    const home = await text(p);
    check("home shows URL expiry notice", home.includes("自動で無効になります"));
    await shot(p, "02-employee-home-mobile");
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("受検をはじめる")).click())]);
    await shot(p, "03-questionnaire-mobile", false);
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "次へ").click());
    await wait(300);
    check("cannot advance with unanswered items", (await text(p)).includes("回答してください"));
    for (let pageNo = 0; pageNo < 10; pageNo++) {
      await p.evaluate(() => {
        document.querySelectorAll("fieldset").forEach((fs, i) => {
          const labels = fs.querySelectorAll("label");
          labels[(i * 7 + 1) % 4].click();
        });
      });
      await wait(150);
      const isLast = await p.evaluate(() => [...document.querySelectorAll("button")].some((b) => b.textContent.includes("回答を送信する")));
      if (isLast) break;
      await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "次へ").click());
      await wait(300);
    }
    await wait(1800);
    check("autosave indicator shown", (await text(p)).includes("自動保存しました"));
    await clickButton(p, "回答を送信する");
    await p.waitForSelector('[role="dialog"]');
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.textContent.includes("送信する")).click())]);
    const body = await text(p);
    check("submit → result page", p.url().includes("/employee/result/") && body.includes("判定結果"), p.url());
    check("result shows profile charts", (await p.$$("svg[role=img]")).length >= 3);
    await shot(p, "04-result-mobile");
    // サーバー側 PDF（PDF_RENDERER=chrome のときのみ）
    const pdfHref = await p.evaluate(() => document.querySelector('a[href^="/api/pdf"]')?.getAttribute("href"));
    if (pdfHref) {
      const pdf = await p.evaluate(async (u) => {
        const r = await fetch(u);
        const b = new Uint8Array(await r.arrayBuffer());
        return { status: r.status, type: r.headers.get("content-type"), head: String.fromCharCode(...b.slice(0, 5)), size: b.length };
      }, pdfHref);
      check("result PDF download (server-side)", pdf.status === 200 && pdf.type === "application/pdf" && pdf.head === "%PDF-" && pdf.size > 20000, JSON.stringify(pdf));
    } else {
      check("result PDF falls back to browser print", (await text(p)).includes("PDF出力・印刷"));
    }
    check("no client errors (employee flow)", p.errors.length === 0, p.errors.join(" | "));
  }

  // ---------- 受検者: 途中保存からの再開 ----------
  {
    const p = await newPage();
    await openAsEmployee(p, "emp.sakura.002@demo.jp");
    check("in-progress shows 続きから", (await text(p)).includes("続きから回答する"));
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("続きから")).click())]);
    const body = await text(p);
    check("resume restores saved answers (24/57)", body.includes("24 / 57"), body.match(/\d+ \/ 57 問/)?.[0]);
    await shot(p, "05-questionnaire-resume", false);
  }

  // ---------- 受検者: 高ストレス・面接指導の申出・他人の結果 ----------
  {
    const p = await newPage();
    await openAsEmployee(p, "emp.sakura.003@demo.jp");
    await Promise.all([p.waitForNavigation({ waitUntil: "networkidle0" }), p.evaluate(() => [...document.querySelectorAll("a")].find((a) => a.textContent.includes("結果を見る")).click())]);
    const body = await text(p);
    check("high-stress result & interview guidance shown", body.includes("高ストレス者に該当します") && body.includes("面接指導"));
    await shot(p, "06-result-high-stress");
    await clickButton(p, "面接指導を申し出る");
    await p.waitForFunction(() => document.body.innerText.includes("同意したものとみなされます"));
    await p.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "申し出る").click());
    await p.waitForFunction(() => document.body.innerText.includes("お申し出いただきました"), { timeout: 10000 });
    check("interview request recorded", true);
    const r = await status(p, `/employee/result/${ids.noConsent}`);
    check("employee cannot view another employee's result", r.body.includes("404") || r.code === 404, `code ${r.code}`);
    const a = await status(p, "/admin");
    check("employee link session cannot open admin pages", a.url.includes("/forbidden"));
  }

  // ---------- 個人専用 URL の無効化 ----------
  {
    const p = await newPage();
    await openAsEmployee(p, "emp.aoba.001@demo.jp");
    check("URL is invalid after the campaign period ended", p.url().includes("/link?state=EXPIRED") && (await text(p)).includes("有効期限は終了"), p.url());
    await shot(p, "07-link-expired");
    await p.goto(`${BASE}/t/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, { waitUntil: "networkidle0" });
    check("unknown token → invalid page with resend guidance", p.url().includes("state=INVALID") && (await text(p)).includes("再送信"));
  }

  // ---------- 本人による URL 再送信（公開フォーム） ----------
  {
    const p = await newPage(true);
    const before = outboxFiles();
    await p.goto(`${BASE}/resend`, { waitUntil: "networkidle0" });
    await p.type('input[name="email"]', "emp.sakura.006@demo.jp");
    await clickButton(p, "再送信する");
    await p.waitForFunction(() => document.body.innerText.includes("登録されている場合"), { timeout: 10000 });
    await shot(p, "08-resend-form-mobile");
    const mail = await waitForMail("emp.sakura.006@demo.jp", before);
    const url = linkIn(mail);
    check("self-service resend delivers the personal URL", !!url && mail.includes("再送信"), url ?? "no mail");
    // 未登録アドレスでも同じ応答（登録有無を推測させない）
    await p.goto(`${BASE}/resend`, { waitUntil: "networkidle0" });
    await p.type('input[name="email"]', "nobody@unknown.example");
    await clickButton(p, "再送信する");
    await p.waitForFunction(() => document.body.innerText.includes("登録されている場合"), { timeout: 10000 });
    check("unknown address gets the same response (no enumeration)", true);
    if (url) {
      await p.goto(url, { waitUntil: "networkidle0" });
      check("resent URL opens the exam", p.url().endsWith("/employee") && (await text(p)).includes("2026年度"), p.url());
    }
  }

  // ---------- 実施者 ----------
  {
    const p = await newPage();
    await login(p, "doctor@demo.jp");
    await shot(p, "09-implementer-dashboard");
    check("implementer dashboard", (await text(p)).includes("担当事業場"));
    await status(p, `/implementer/companies/${ids.companies["sakura-tech"]}?filter=high`);
    check("implementer sees high-stress list", (await text(p)).includes("高ストレス"));
    const r = await status(p, `/implementer/responses/${ids.noConsent}`);
    check("implementer can view non-consented result", r.code === 200 && r.body.includes("ストレスプロフィール"));
    await p.type('textarea[name="body"]', "E2E テスト: 本人へ電話連絡。");
    await clickButton(p, "メモを追加");
    await p.waitForFunction(() => document.body.innerText.includes("対応メモを記録しました"), { timeout: 10000 });
    check("implementer adds follow-up note", (await text(p)).includes("E2E テスト"));
    await status(p, "/implementer/high-stress");
    check("high-stress list includes requested interview", (await text(p)).includes("本人申出あり"));
    await status(p, `/implementer/companies/${ids.companies["sakura-tech"]}/analysis`);
    const ab = await text(p);
    check("group analysis renders judgment chart", ab.includes("総合健康リスク") && ab.includes("量－コントロール判定図"));
    await shot(p, "10-analysis-sakura");
    await status(p, `/implementer/companies/${ids.companies["midori-foods"]}/analysis`);
    const mb = await text(p);
    check("80-item analysis shows new scales + suppression of <10 depts", mb.includes("ワーク・エンゲイジメント") && mb.includes("10人未満"));
    const c = await status(p, `/implementer/companies/${ids.companies["aoba-care"]}`);
    check("implementer cannot access unassigned tenant", c.body.includes("404"), `code ${c.code}`);
    const csv = await p.evaluate(async (u) => (await fetch(u)).text(), `/api/companies/${ids.companies["sakura-tech"]}/results-csv`);
    check("implementer results CSV", csv.includes("社員番号") && csv.includes("高ストレス"));
    check("no client errors (implementer)", p.errors.length === 0, p.errors.join(" | "));
  }

  // ---------- 実施事務従事者（社労士）: 受検状況・個別再送・不達・アドレス修正 ----------
  {
    const p = await newPage();
    await login(p, "sharoushi@demo.jp");
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}`);
    const body = await text(p);
    check("staff sees submission status", body.includes("受検状況") && body.includes("済"));
    check("staff sees bounce errors with reason (メール不達 2名)", /メール不達\s*2名/.test(body) && body.includes("550 5.1.1"));
    check("staff page never contains personal URLs", !(await html(p)).includes("/t/"));
    await shot(p, "11-staff-company");

    // 個別再送（未受検の 6 番以外の人: 7 番）
    const before = outboxFiles();
    const row = await p.evaluate(() => {
      const tr = [...document.querySelectorAll("tbody tr")].find((r) => r.innerText.includes("SA1007"));
      tr.querySelector("form button").click();
      return tr.innerText.split("\t")[1];
    });
    const resent = await waitForMail("emp.sakura.007@demo.jp", before);
    check("staff per-employee resend sends URL to the employee only", !!linkIn(resent), row);
    await p.waitForFunction(() => document.body.innerText.includes("再送しました"), { timeout: 10000 });
    check("resend result shown inline without exposing URL", !(await html(p)).includes("/t/"));

    // 不達アドレスの修正（未回答の 4 番）→ 新アドレスに案内が届く
    const before2 = outboxFiles();
    await p.evaluate(() => {
      const tr = [...document.querySelectorAll("tbody tr")].find((r) => r.innerText.includes("SA1004"));
      tr.querySelector("details").open = true;
      const input = tr.querySelector('input[name="email"]');
      input.value = "emp.sakura.004.fixed@demo.jp";
      [...tr.querySelectorAll("button")].find((b) => b.textContent.includes("修正して送信")).click();
    });
    const fixedMail = await waitForMail("emp.sakura.004.fixed@demo.jp", before2);
    check("staff corrects bounced address → invitation re-sent", !!linkIn(fixedMail));
    await p.waitForFunction(() => document.body.innerText.includes("アドレスを修正し"), { timeout: 10000 });
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}`);
    const after = await text(p);
    check("bounce count decreases after correction", /メール不達\s*1名/.test(after), after.match(/メール不達[^\n]*\n[^\n]*/)?.[0]);
    await shot(p, "12-staff-after-fix");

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
    const pdfDenied = await p.evaluate(async (u) => (await fetch(u)).status, `/api/pdf?path=${encodeURIComponent(`/staff/responses/${ids.noConsent}`)}`);
    check("staff cannot obtain a PDF of a non-consented result", pdfDenied === 404, `status ${pdfDenied}`);
    const gcsv = await p.evaluate(async (u) => (await fetch(u)).text(), `/api/companies/${ids.companies["sakura-tech"]}/group-csv`);
    check("staff group CSV export", gcsv.includes("総合健康リスク"));
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}`);
    await clickButton(p, "名に送信");
    await p.waitForFunction(() => document.body.innerText.includes("リマインドを"), { timeout: 15000 });
    const remindMsg = await text(p);
    check("staff sends reminders (suppressed bounced address reported)", remindMsg.includes("送信停止中 1件"), remindMsg.match(/リマインドを[^\n]+/)?.[0]);
    await status(p, `/staff/companies/${ids.companies["sakura-tech"]}/analysis?dept=${encodeURIComponent("開発部")}`);
    check("department drill-down", (await text(p)).includes("開発部"));
    await shot(p, "13-staff-analysis-dept");
  }

  // ---------- 小規模事業場（10人未満） ----------
  {
    const p = await newPage();
    await login(p, "hr@hikari.demo.jp");
    await status(p, `/staff/companies/${ids.companies["hikari-design"]}/analysis`);
    check("company with <10 respondents is suppressed", (await text(p)).includes("集団分析結果を表示できません"));
  }

  // ---------- システム運営管理者 ----------
  {
    const p = await newPage();
    await login(p, "admin@demo.jp");
    await shot(p, "14-admin-companies");
    const r = await status(p, `/implementer/responses/${ids.noConsent}`);
    check("admin blocked from individual results", r.url.includes("/forbidden"));
    await status(p, `/admin/companies/${ids.companies["sakura-tech"]}`);
    const cp = await text(p);
    check("admin company page shows contract & seats, no results", cp.includes("契約人数枠") && cp.includes("42 / 50") && !cp.includes("高ストレス者に該当"));
    check("admin company page never contains personal URLs", !(await html(p)).includes("/t/"));
    await shot(p, "15-admin-company");

    // 人数枠: 残り 8 名の企業に 9 名登録 → 1 名はエラー
    const csv = ["社員番号,氏名,メールアドレス,性別,部署名,生年", ...Array.from({ length: 9 }, (_, i) => `E2E${i},E2E 太郎${i},e2e.seat.${i}.${Date.now()}@demo.jp,男,開発部,1990`)].join("\n");
    await p.evaluate((v) => {
      const ta = document.querySelector('textarea[name="csv"]');
      ta.value = v;
    }, csv);
    await clickButton(p, "登録する");
    await p.waitForFunction(() => document.body.innerText.includes("名を登録しました"), { timeout: 20000 });
    const imp = await text(p);
    check("seat limit enforced on import (8 created, 1 rejected)", imp.includes("8 名を登録しました") && imp.includes("契約人数枠（50名）を超える"), imp.match(/\d+ 名を登録しました[^\n]*/)?.[0]);

    // 契約停止 → 受検者の URL は即時無効
    await p.evaluate(() => (document.querySelector("details summary").parentElement.open = true));
    await p.select('select[name="contractStatus"]', "SUSPENDED");
    await clickButton(p, "更新する");
    await p.waitForFunction(() => document.body.innerText.includes("契約内容を更新しました"), { timeout: 10000 });
    const e = await newPage();
    await openAsEmployee(e, "emp.sakura.002@demo.jp");
    check("suspended contract disables employee URLs immediately", e.url().includes("state=SUSPENDED"), e.url());
    await p.select('select[name="contractStatus"]', "ACTIVE");
    await clickButton(p, "更新する");
    await p.waitForFunction(() => document.body.innerText.includes("契約内容を更新しました"), { timeout: 10000 });

    // アカウント発行 → 設定用 URL → 本人がパスワード設定 → ログイン
    await status(p, "/admin/accounts");
    const newEmail = `e2e-${Date.now()}@demo.jp`;
    await p.select('select[name="role"]', "IMPLEMENTER");
    await p.select('select[name="qualification"]', "保健師");
    await p.type('input[name="name"]', "E2E 保健師");
    await p.type('input[name="email"]', newEmail);
    await clickButton(p, "発行する");
    await p.waitForFunction(() => document.body.innerText.includes("パスワード設定メールを送信しました"), { timeout: 10000 });
    const setupUrl = (await text(p)).match(/https?:\/\/\S+\/account\/password\/[A-Za-z0-9_-]+/)?.[0];
    check("admin issues account → setup URL mailed (shown only when mail is not really sent)", !!setupUrl);
    const n = await newPage();
    await n.goto(setupUrl, { waitUntil: "networkidle0" });
    await n.type('input[name="password"]', "Setup-pass-2027");
    await n.type('input[name="confirm"]', "Setup-pass-2027");
    await Promise.all([n.waitForNavigation({ waitUntil: "networkidle0" }), clickButton(n, "設定する")]);
    check("password set via one-time URL", n.url().includes("/login?password=updated"));
    await login(n, newEmail, "Setup-pass-2027");
    check("new account can log in", n.url().endsWith("/implementer"), n.url());
    await n.goto(setupUrl, { waitUntil: "networkidle0" });
    check("setup URL cannot be reused", (await text(n)).includes("URLが無効です"));

    await status(p, "/admin/mail?filter=errors");
    const mailPage = await text(p);
    check("mail log shows bounces with reason; URLs are redacted", mailPage.includes("不達") && !(await html(p)).match(/\/t\/[A-Za-z0-9_-]{20,}/));
    await shot(p, "16-admin-mail-errors");
    await status(p, "/admin/audit");
    const a = await text(p);
    check("audit log records result views, URL resend & email correction", a.includes("個人結果の閲覧") && a.includes("個人専用URLの個別再送") && a.includes("受検者メールアドレス修正"));
    await status(p, "/admin/integrations");
    check("integrations page lists API & webhook status", (await text(p)).includes("/api/v1/companies"));
    await shot(p, "17-admin-integrations");
  }
} catch (e) {
  check("script error", false, e.stack);
} finally {
  await browser.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);
