export const ROLES = ["SYSTEM_ADMIN", "IMPLEMENTER", "STAFF", "EMPLOYEE"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  SYSTEM_ADMIN: "システム運営管理者",
  IMPLEMENTER: "実施者（医師・保健師等）",
  STAFF: "実施事務従事者",
  EMPLOYEE: "受検者",
};

export const ROLE_HOME: Record<Role, string> = {
  SYSTEM_ADMIN: "/admin",
  IMPLEMENTER: "/implementer",
  STAFF: "/staff",
  EMPLOYEE: "/employee",
};

export const PARTNER_KIND_LABEL: Record<string, string> = {
  SHAROUSHI: "社労士事務所",
  KENSHIN: "健診会社",
  DIRECT: "直接契約",
};

export const QUESTIONNAIRE_LABEL: Record<string, string> = {
  BJSQ57: "職業性ストレス簡易調査票（57項目）",
  BJSQ80: "新職業性ストレス簡易調査票（80項目）",
};

export const HIGH_STRESS_METHOD_LABEL: Record<string, string> = {
  SUM: "合計点数を使う方法",
  CONVERTED: "素点換算表を使う方法",
};

export const RESPONSE_STATUS_LABEL: Record<string, string> = {
  NOT_STARTED: "未受検",
  IN_PROGRESS: "回答中",
  SUBMITTED: "受検済",
};

export const FOLLOW_UP_STATUS = [
  "NONE",
  "TO_RECOMMEND",
  "RECOMMENDED",
  "APPLIED",
  "SCHEDULED",
  "COMPLETED",
  "DECLINED",
] as const;
export type FollowUpStatus = (typeof FOLLOW_UP_STATUS)[number];

export const FOLLOW_UP_LABEL: Record<FollowUpStatus, string> = {
  NONE: "—",
  TO_RECOMMEND: "勧奨予定",
  RECOMMENDED: "勧奨済",
  APPLIED: "本人申出あり",
  SCHEDULED: "面接日程調整済",
  COMPLETED: "面接指導実施済",
  DECLINED: "本人辞退",
};

export const CAMPAIGN_STATUS_LABEL: Record<string, string> = {
  DRAFT: "準備中",
  OPEN: "実施中",
  CLOSED: "終了",
};

/** 集団分析で個人が特定されるおそれがあるため、原則として集計対象外とする最小人数（指針: 10人未満） */
export const MIN_GROUP_SIZE = 10;

// ---------------- 契約・課金 ----------------

/** 料金プラン（契約人数枠の既定値）。金額・名称は運用開始前に確定させる想定のプレースホルダー。 */
export const PLANS = {
  LIGHT: { label: "ライト（〜20名）", seats: 20 },
  STANDARD: { label: "スタンダード（〜50名）", seats: 50 },
  PREMIUM: { label: "プレミアム（〜100名）", seats: 100 },
} as const;
export type PlanCode = keyof typeof PLANS;
export const PLAN_CODES = Object.keys(PLANS) as PlanCode[];

export const CONTRACT_STATUSES = ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED", "CANCELED"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];
export const CONTRACT_STATUS_LABEL: Record<ContractStatus, string> = {
  TRIAL: "試用中",
  ACTIVE: "有効",
  PAST_DUE: "支払遅延",
  SUSPENDED: "停止",
  CANCELED: "解約",
};

export const BILLING_METHOD_LABEL: Record<string, string> = {
  INVOICE: "請求書払い",
  STRIPE: "Stripe（自動決済）",
};

export const PROVISIONED_BY_LABEL: Record<string, string> = {
  ADMIN: "管理画面",
  API: "API",
  WEBHOOK: "決済Webhook",
};

// ---------------- メール ----------------

export const MAIL_KIND_LABEL: Record<string, string> = {
  INVITATION: "受検案内",
  REMINDER: "受検リマインド",
  RESEND: "URL再送信",
  INTERVIEW_GUIDE: "面接指導の案内",
  ACCOUNT_SETUP: "アカウント設定",
  PASSWORD_RESET: "パスワード再設定",
};

export const MAIL_STATUS_LABEL: Record<string, string> = {
  QUEUED: "送信待ち",
  SENT: "送信済",
  DELIVERED: "配信済",
  BOUNCED: "不達",
  COMPLAINED: "迷惑メール報告",
  FAILED: "送信エラー",
  SUPPRESSED: "送信停止中",
};

export const MAIL_TRIGGER_LABEL: Record<string, string> = {
  MANUAL: "手動",
  SELF_SERVICE: "本人による再送信",
  AUTO: "自動",
  API: "API",
};

/** 不達として扱うメール状態（画面でエラー表示する） */
export const MAIL_ERROR_STATUSES = ["BOUNCED", "COMPLAINED", "FAILED", "SUPPRESSED"];
