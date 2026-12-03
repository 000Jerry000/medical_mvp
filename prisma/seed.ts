/**
 * デモ用モックデータ投入スクリプト
 *   npm run db:seed
 *
 * 乱数はシード固定（毎回同じデータ）。氏名・企業名・回答はすべて架空。
 * 回答は「個人の潜在ストレス水準 + 部署ごとの職場環境の傾向 + 項目ごとのゆらぎ」から生成し、
 * 部署間で集団分析（判定図）の差が見えるようにしている。
 */
import { PrismaClient, type Prisma } from "@prisma/client";
import bcrypt from "bcryptjs";
import { encryptJson } from "../src/lib/crypto";
import { allItemIds, type Answers } from "../src/lib/stresscheck/questionnaires";
import { scoreResponse, stressPoint, type HighStressMethod, type Sex } from "../src/lib/stresscheck/scoring";

const prisma = new PrismaClient();

// ---------------- 乱数（mulberry32） ----------------
let seed = 20261130;
function rand() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const normal = () => Math.sqrt(-2 * Math.log(rand() || 1e-9)) * Math.cos(2 * Math.PI * rand());
const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
const clamp = (x: number) => Math.max(1, Math.min(4, Math.round(x)));

// ---------------- 架空の氏名 ----------------
const SURNAMES = ["佐藤", "鈴木", "高橋", "田中", "伊藤", "渡辺", "山本", "中村", "小林", "加藤", "吉田", "山田", "佐々木", "山口", "松本", "井上", "木村", "林", "斎藤", "清水", "山崎", "森", "池田", "橋本", "阿部", "石川", "山下", "中島", "石井", "小川", "前田", "岡田", "長谷川", "藤田", "後藤", "近藤", "村上", "遠藤", "青木", "坂本"];
const MALE_NAMES = ["翔太", "大輔", "健太", "拓也", "直樹", "亮", "和也", "雄一", "誠", "隆", "陽介", "悠斗", "蓮", "大樹", "浩二", "達也", "智也", "慎也", "修", "優太"];
const FEMALE_NAMES = ["美咲", "陽子", "彩", "愛", "由美", "真由美", "恵", "裕子", "智子", "さくら", "葵", "結衣", "麻衣", "千尋", "奈々", "明美", "香織", "瞳", "沙織", "里奈"];

// ---------------- 回答生成 ----------------
type Climate = { base: number; load: number; control: number; boss: number; peer: number; org: number };
const NEUTRAL: Climate = { base: 0, load: 0, control: 0, boss: 0, peer: 0, org: 0 };

/** stress = その項目の「ストレスの高さ」（1〜4）。回答値へは採点規則の逆変換で戻す */
function genAnswers(q: string, z: number, c: Climate): Answers {
  const a: Answers = {};
  const s = (mean: number, sd = 0.7) => clamp(mean + normal() * sd);
  for (const id of allItemIds(q)) {
    const sec = id[0];
    const no = Number(id.slice(1));
    let stress: number;
    if (sec === "A") {
      let m = 2.2 + 0.45 * z;
      if (no <= 3) m += 0.7 + c.load;
      if (no >= 8 && no <= 10) m += 0.15 + c.control;
      if (no === 7) m -= 0.3;
      stress = s(m);
    } else if (sec === "B") {
      const m = no <= 3 ? 2.6 + 0.5 * z : no >= 19 ? 1.5 + 0.55 * z : 1.55 + 0.66 * z;
      stress = s(m + c.base * 0.5);
    } else if (sec === "C") {
      const who = (no - 1) % 3; // 0=上司 1=同僚 2=家族
      const m = (who === 2 ? 1.7 : who === 0 ? 2.45 : 2.3) + 0.35 * z + (who === 0 ? c.boss : who === 1 ? c.peer : 0);
      stress = s(m);
    } else if (sec === "D") {
      stress = s(2.2 + 0.5 * z);
    } else {
      // 80項目版の追加項目: 望ましくない方向を stress とする
      const m = id === "H1" ? 1.3 + 0.35 * z : 2.4 + 0.4 * z + c.org * (sec === "G" ? 1 : 0.5);
      stress = s(m);
    }
    // stress → 回答値
    if (/^[ABCD]/.test(id)) {
      a[id] = stressPoint(id, stress) === stress ? stress : 5 - stress;
    } else {
      const sodaIsBad = ["E1", "E2", "F3", "G7", "H1"].includes(id);
      a[id] = sodaIsBad ? 5 - stress : stress;
    }
  }
  return a;
}

// ---------------- データ定義 ----------------
type DeptDef = { name: string; size: number; climate: Climate };
type CompanyDef = {
  code: string;
  short: string;
  name: string;
  partner: string | null;
  address: string;
  contactName: string;
  depts: DeptDef[];
  plan: "LIGHT" | "STANDARD" | "PREMIUM";
  seatLimit: number;
  campaign: { name: string; questionnaire: "BJSQ57" | "BJSQ80"; method: HighStressMethod; startOffset: number; endOffset: number; status: "OPEN" | "CLOSED"; completion: number };
};

const DAY = 86400000;
const BOUNCE_DETAIL = "Permanent / General / 550 5.1.1 Recipient address rejected: User unknown";
const NOW = Date.now();

const COMPANIES: CompanyDef[] = [
  {
    code: "sakura-tech",
    plan: "STANDARD",
    seatLimit: 50,
    short: "sakura",
    name: "株式会社さくらテック",
    partner: "miraisr",
    address: "東京都渋谷区桜丘町 1-2-3",
    contactName: "高橋 由美",
    depts: [
      { name: "開発部", size: 18, climate: { ...NEUTRAL, base: 0.35, load: 0.6, control: 0.1, boss: 0.1, peer: -0.1 } },
      { name: "営業部", size: 12, climate: { ...NEUTRAL, base: 0.2, load: 0.3, control: -0.1, boss: 0.5, peer: 0.2, org: 0.3 } },
      { name: "管理部", size: 12, climate: { ...NEUTRAL, base: -0.3, load: -0.15, control: -0.1, boss: -0.15, peer: -0.15 } },
    ],
    campaign: { name: "2026年度 ストレスチェック", questionnaire: "BJSQ57", method: "SUM", startOffset: -20, endOffset: 19, status: "OPEN", completion: 0.8 },
  },
  {
    code: "midori-foods",
    plan: "STANDARD",
    seatLimit: 50,
    short: "midori",
    name: "有限会社みどり食品",
    partner: "miraisr",
    address: "埼玉県川口市本町 4-5-6",
    contactName: "石井 浩二",
    depts: [
      { name: "製造部", size: 20, climate: { ...NEUTRAL, base: 0.25, load: 0.3, control: 0.5, boss: 0.2, peer: 0, org: 0.3 } },
      { name: "品質管理部", size: 8, climate: { ...NEUTRAL, base: 0, load: 0.1, control: 0, boss: -0.2, peer: -0.2 } },
      { name: "総務部", size: 7, climate: { ...NEUTRAL, base: -0.2, load: -0.2, control: -0.1, boss: 0, peer: -0.2, org: -0.2 } },
    ],
    campaign: { name: "2026年度 ストレスチェック（80項目版）", questionnaire: "BJSQ80", method: "SUM", startOffset: -14, endOffset: 16, status: "OPEN", completion: 0.86 },
  },
  {
    code: "aoba-care",
    plan: "STANDARD",
    seatLimit: 30,
    short: "aoba",
    name: "青葉介護サービス株式会社",
    partner: "tokyohc",
    address: "神奈川県横浜市青葉区青葉台 7-8-9",
    contactName: "前田 明美",
    depts: [
      { name: "訪問介護事業部", size: 15, climate: { ...NEUTRAL, base: 0.45, load: 0.4, control: 0.2, boss: 0.4, peer: 0.3, org: 0.4 } },
      { name: "デイサービス事業部", size: 13, climate: { ...NEUTRAL, base: 0.1, load: 0.2, control: 0.1, boss: -0.1, peer: -0.3, org: 0.1 } },
    ],
    campaign: { name: "2026年度 ストレスチェック", questionnaire: "BJSQ57", method: "CONVERTED", startOffset: -60, endOffset: -25, status: "CLOSED", completion: 0.93 },
  },
  {
    code: "hikari-design",
    plan: "LIGHT",
    seatLimit: 20,
    short: "hikari",
    name: "合同会社ひかり設計",
    partner: null,
    address: "東京都世田谷区三軒茶屋 2-4-6",
    contactName: "小林 直樹",
    depts: [{ name: "設計部", size: 12, climate: { ...NEUTRAL, base: 0.1, load: 0.3 } }],
    campaign: { name: "2026年度 ストレスチェック", questionnaire: "BJSQ57", method: "SUM", startOffset: -7, endOffset: 23, status: "OPEN", completion: 0.45 },
  },
];

const NOTE_TEMPLATES = [
  "本人へ結果通知と面接指導の案内を個別に送付。",
  "本人より面接指導の申出あり。日程候補を3つ提示。",
  "面接指導実施。長時間労働（月60時間程度）あり。業務量の調整について就業上の措置意見を検討。",
  "面接指導実施。睡眠不足の訴えあり。1か月後にフォロー面談を予定。",
  "電話で状況確認。現時点では面接指導は希望しないとのこと。相談窓口を案内済み。",
];

async function main() {
  console.log("既存データを削除しています…");
  await prisma.auditLog.deleteMany();
  await prisma.mailLog.deleteMany();
  await prisma.examLink.deleteMany();
  await prisma.userToken.deleteMany();
  await prisma.apiKey.deleteMany();
  await prisma.externalEvent.deleteMany();
  await prisma.followUpNote.deleteMany();
  await prisma.response.deleteMany();
  await prisma.campaign.deleteMany();
  await prisma.employee.deleteMany();
  await prisma.companyAssignment.deleteMany();
  await prisma.department.deleteMany();
  await prisma.company.deleteMany();
  await prisma.partner.deleteMany();
  await prisma.user.deleteMany();

  const pw = await bcrypt.hash("demo1234", 10);

  const partners = {
    miraisr: await prisma.partner.create({ data: { name: "みらい社会保険労務士事務所", kind: "SHAROUSHI" } }),
    tokyohc: await prisma.partner.create({ data: { name: "東京ヘルスケア健診センター", kind: "KENSHIN" } }),
  };

  const mkUser = (email: string, name: string, role: string, extra: Record<string, string> = {}) =>
    prisma.user.create({ data: { email, name, role, passwordHash: pw, ...extra } });

  const admin = await mkUser("admin@demo.jp", "運営 太郎", "SYSTEM_ADMIN", { organization: "ストレスチェック クラウド運営事務局" });
  const doctor = await mkUser("doctor@demo.jp", "山田 誠", "IMPLEMENTER", { qualification: "医師", organization: "やまだ産業医事務所（産業医）" });
  const nurse = await mkUser("hoken@demo.jp", "佐藤 美咲", "IMPLEMENTER", { qualification: "保健師", organization: "東京ヘルスケア健診センター" });
  const sharoushi = await mkUser("sharoushi@demo.jp", "鈴木 健一", "STAFF", { organization: "みらい社会保険労務士事務所" });
  const hrSakura = await mkUser("hr@sakura-tech.demo.jp", "高橋 由美", "STAFF", { organization: "株式会社さくらテック 総務課" });
  const kenshinStaff = await mkUser("kenshin-staff@demo.jp", "中村 さやか", "STAFF", { organization: "東京ヘルスケア健診センター 事務局" });
  const hrHikari = await mkUser("hr@hikari.demo.jp", "小林 直樹", "STAFF", { organization: "合同会社ひかり設計" });

  const assignments: Record<string, { userId: string; role: string }[]> = {
    "sakura-tech": [
      { userId: doctor.id, role: "IMPLEMENTER" },
      { userId: sharoushi.id, role: "STAFF" },
      { userId: hrSakura.id, role: "STAFF" },
    ],
    "midori-foods": [
      { userId: doctor.id, role: "IMPLEMENTER" },
      { userId: sharoushi.id, role: "STAFF" },
    ],
    "aoba-care": [
      { userId: nurse.id, role: "IMPLEMENTER" },
      { userId: kenshinStaff.id, role: "STAFF" },
    ],
    "hikari-design": [
      { userId: doctor.id, role: "IMPLEMENTER" },
      { userId: hrHikari.id, role: "STAFF" },
    ],
  };

  let totalHigh = 0;
  let totalSubmitted = 0;
  const mailRows: Prisma.MailLogCreateManyInput[] = [];

  for (const cdef of COMPANIES) {
    const company = await prisma.company.create({
      data: {
        code: cdef.code,
        name: cdef.name,
        partnerId: cdef.partner ? partners[cdef.partner as keyof typeof partners].id : null,
        address: cdef.address,
        contactName: cdef.contactName,
        contractPlan: cdef.plan,
        seatLimit: cdef.seatLimit,
        contractStatus: "ACTIVE",
        contractStartsAt: new Date(NOW - 120 * DAY),
        billingMethod: "INVOICE",
        createdAt: new Date(NOW - 120 * DAY),
      },
    });
    for (const a of assignments[cdef.code]) {
      await prisma.companyAssignment.create({ data: { companyId: company.id, ...a } });
    }
    const camp = cdef.campaign;
    const campaign = await prisma.campaign.create({
      data: {
        companyId: company.id,
        name: camp.name,
        questionnaire: camp.questionnaire,
        highStressMethod: camp.method,
        startsAt: new Date(NOW + camp.startOffset * DAY),
        endsAt: new Date(NOW + camp.endOffset * DAY),
        status: camp.status,
        resultGraceDays: 0,
        autoInvite: true,
        invitationSentAt: new Date(NOW + camp.startOffset * DAY + 9 * 3600_000),
      },
    });
    const implementerId = assignments[cdef.code].find((a) => a.role === "IMPLEMENTER")!.userId;

    let empNo = 0;
    let highInCompany = 0;
    let submittedInCompany = 0;
    for (const d of cdef.depts) {
      const dept = await prisma.department.create({ data: { companyId: company.id, name: d.name } });
      for (let i = 0; i < d.size; i++) {
        empNo++;
        const sex: Sex = rand() < (cdef.code === "aoba-care" ? 0.7 : 0.4) ? "FEMALE" : "MALE";
        const name = `${pick(SURNAMES)} ${pick(sex === "MALE" ? MALE_NAMES : FEMALE_NAMES)}`;
        // さくらテックの 4・5 番は登録アドレスの誤りで案内メールが不達になった例（.invalid は不達をシミュレート）
        const bounced = cdef.short === "sakura" && (empNo === 4 || empNo === 5);
        const email = `emp.${cdef.short}.${String(empNo).padStart(3, "0")}@${bounced ? "demo-typo.invalid" : "demo.jp"}`;
        // 受検者はパスワードを持たない（個人専用 URL でのみ利用）
        const user = await prisma.user.create({
          data: {
            email,
            name,
            role: "EMPLOYEE",
            ...(bounced ? { emailStatus: "BOUNCED", emailStatusDetail: BOUNCE_DETAIL, emailStatusAt: new Date(NOW + camp.startOffset * DAY + 9.1 * 3600_000) } : {}),
          },
        });
        const employee = await prisma.employee.create({
          data: {
            userId: user.id,
            companyId: company.id,
            departmentId: dept.id,
            employeeNo: `${cdef.short.slice(0, 2).toUpperCase()}${String(1000 + empNo)}`,
            sex,
            birthYear: 1966 + Math.floor(rand() * 38),
          },
        });

        // デモ用に状態を固定する従業員（ログイン画面から選べるアカウント）
        const fixed = cdef.short === "sakura" ? ({ 1: "NOT_STARTED", 2: "IN_PROGRESS", 3: "HIGH", 4: "NOT_STARTED", 5: "NOT_STARTED" } as Record<number, string>)[empNo] : undefined;

        // 受検案内メール（実施回の開始日に一斉送信した想定）
        mailRows.push({
          companyId: company.id,
          campaignId: campaign.id,
          employeeId: employee.id,
          userId: user.id,
          toEmail: email,
          toName: name,
          kind: "INVITATION",
          trigger: "AUTO",
          subject: `【${cdef.name}】ストレスチェック受検のご案内`,
          body: `${name} 様\n\n${cdef.name}では、労働安全衛生法に基づくストレスチェック「${camp.name}」を実施します。\n下記のあなた専用URLから受検してください。ID・パスワードは不要です。\n\n■ あなた専用のURL（他の人に転送しないでください）\nhttps://stresscheck.example.jp/t/（個人専用URL — 記録時は伏せ字）`,
          status: bounced ? "BOUNCED" : "DELIVERED",
          statusDetail: bounced ? BOUNCE_DETAIL : null,
          provider: "log",
          providerMessageId: `seed-${employee.id}`,
          statusAt: new Date(NOW + camp.startOffset * DAY + 9.1 * 3600_000),
          createdAt: new Date(NOW + camp.startOffset * DAY + 9 * 3600_000),
        });

        let status: "NOT_STARTED" | "IN_PROGRESS" | "SUBMITTED";
        if (fixed === "NOT_STARTED") status = "NOT_STARTED";
        else if (fixed === "IN_PROGRESS") status = "IN_PROGRESS";
        else if (fixed === "HIGH") status = "SUBMITTED";
        else {
          const r = rand();
          status = r < camp.completion ? "SUBMITTED" : r < camp.completion + (1 - camp.completion) / 2 && camp.status === "OPEN" ? "IN_PROGRESS" : "NOT_STARTED";
        }
        if (status === "NOT_STARTED") continue;

        let z = normal() * 0.9 + d.climate.base;
        let answers = genAnswers(camp.questionnaire, z, d.climate);
        if (fixed === "HIGH") {
          // 確実に高ストレスとなる回答を生成
          z = 2.2;
          do answers = genAnswers(camp.questionnaire, (z += 0.1), d.climate);
          while (!scoreResponse(camp.questionnaire, answers, sex, camp.method).highStress.isHighStress);
        }

        const startedAt = new Date(NOW + (camp.startOffset + rand() * Math.min(10, -camp.startOffset)) * DAY);
        if (status === "IN_PROGRESS") {
          const ids = allItemIds(camp.questionnaire);
          const keep = fixed ? 24 : Math.floor(ids.length * (0.2 + rand() * 0.6));
          const partial = Object.fromEntries(ids.slice(0, keep).map((id) => [id, answers[id]]));
          await prisma.response.create({
            data: {
              campaignId: campaign.id,
              employeeId: employee.id,
              companyId: company.id,
              status,
              answersEnc: encryptJson(partial),
              progress: keep,
              startedAt,
            },
          });
          continue;
        }

        const result = scoreResponse(camp.questionnaire, answers, sex, camp.method);
        const high = result.highStress.isHighStress;
        submittedInCompany++;
        if (high) highInCompany++;

        // 同意・申出・面接指導のステータス
        let consent = !fixed && rand() < 0.3;
        let requested = false;
        let follow = high ? "TO_RECOMMEND" : "NONE";
        if (high && !fixed) {
          const r = rand();
          const closed = camp.status === "CLOSED";
          if (r < (closed ? 0.25 : 0.25)) follow = "RECOMMENDED";
          else if (r < (closed ? 0.45 : 0.45)) {
            follow = "APPLIED";
            requested = true;
          } else if (r < (closed ? 0.65 : 0.55)) {
            follow = "SCHEDULED";
            requested = true;
          } else if (r < (closed ? 0.85 : 0.6)) {
            follow = "COMPLETED";
            requested = true;
          } else if (r < 0.9 && closed) follow = "DECLINED";
          if (requested) consent = consent || rand() < 0.5;
        }
        const submittedAt = new Date(Math.min(NOW - DAY / 2, startedAt.getTime() + rand() * 2 * DAY));
        const response = await prisma.response.create({
          data: {
            campaignId: campaign.id,
            employeeId: employee.id,
            companyId: company.id,
            status: "SUBMITTED",
            answersEnc: encryptJson(answers),
            progress: Object.keys(answers).length,
            startedAt,
            submittedAt,
            resultEnc: encryptJson(result),
            isHighStress: high,
            consentToShare: consent,
            consentAt: consent ? submittedAt : null,
            interviewRequested: requested,
            interviewRequestedAt: requested ? new Date(submittedAt.getTime() + 2 * DAY) : null,
            followUpStatus: follow,
          },
        });
        if (follow !== "TO_RECOMMEND" && follow !== "NONE") {
          const notes = follow === "COMPLETED" ? [0, 1, pick([2, 3])] : follow === "SCHEDULED" ? [0, 1] : follow === "DECLINED" ? [0, 4] : [0];
          for (const [k, ni] of notes.entries()) {
            await prisma.followUpNote.create({
              data: {
                responseId: response.id,
                authorId: implementerId,
                bodyEnc: encryptJson(NOTE_TEMPLATES[ni]),
                createdAt: new Date(submittedAt.getTime() + (k + 1) * 3 * DAY),
              },
            });
          }
        }
      }
    }
    totalHigh += highInCompany;
    totalSubmitted += submittedInCompany;
    console.log(`  ${cdef.name}: 従業員 ${empNo}名 / 受検済 ${submittedInCompany}名 / 高ストレス ${highInCompany}名`);

    if (cdef.short === "sakura") {
      // 3 日前に未受検者へリマインドを送った想定
      const pending = await prisma.employee.findMany({
        where: { companyId: company.id, NOT: { responses: { some: { campaignId: campaign.id, status: "SUBMITTED" } } } },
        include: { user: true },
      });
      for (const e of pending) {
        const bounced = e.user.emailStatus !== "OK";
        mailRows.push({
          companyId: company.id,
          campaignId: campaign.id,
          employeeId: e.id,
          userId: e.userId,
          toEmail: e.user.email,
          toName: e.user.name,
          kind: "REMINDER",
          trigger: "MANUAL",
          sentById: hrSakura.id,
          subject: `【${cdef.name}】ストレスチェック受検のお願い`,
          body: `${e.user.name} 様\n\nストレスチェック「${camp.name}」の受検期限が近づいています。\n\n■ あなた専用のURL（他の人に転送しないでください）\nhttps://stresscheck.example.jp/t/（個人専用URL — 記録時は伏せ字）`,
          status: bounced ? "SUPPRESSED" : "DELIVERED",
          statusDetail: bounced ? "過去の不達のため送信を停止しています。メールアドレスを修正してください。" : null,
          provider: bounced ? null : "log",
          providerMessageId: bounced ? null : `seed-r-${e.id}`,
          statusAt: new Date(NOW - 3 * DAY),
          createdAt: new Date(NOW - 3 * DAY),
        });
      }
    }
  }

  await prisma.mailLog.createMany({ data: mailRows });

  await prisma.auditLog.create({ data: { userId: admin.id, action: "LOGIN", createdAt: new Date(NOW - 2 * DAY) } });

  console.log(`完了: 受検済 ${totalSubmitted}名 / 高ストレス ${totalHigh}名（${((totalHigh / totalSubmitted) * 100).toFixed(1)}%）`);
  console.log("管理者デモアカウントのパスワードはすべて demo1234 です（受検者はパスワードなし・個人専用 URL で利用）。");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
