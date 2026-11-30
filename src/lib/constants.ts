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
