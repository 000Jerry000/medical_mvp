/**
 * 実施回の期間判定（純粋関数）。
 *
 * - 回答できるのは: 状態が OPEN かつ 開始日時 ≦ 現在 ≦ 終了日時
 * - 個人専用 URL が有効なのは: 開始日時 ≦ 現在 ≦ 終了日時 + 結果閲覧の猶予日数（状態が DRAFT 以外）
 *   → 実施期間が終わると URL は自動的に無効になる（定期処理は不要。アクセス時に毎回判定）
 */
export type CampaignWindow = {
  status: string;
  startsAt: Date;
  endsAt: Date;
  resultGraceDays: number;
};

const DAY_MS = 86_400_000;

export function linkDeadline(c: Pick<CampaignWindow, "endsAt" | "resultGraceDays">): Date {
  return new Date(c.endsAt.getTime() + Math.max(0, c.resultGraceDays) * DAY_MS);
}

export function isAnswerable(c: CampaignWindow, now = new Date()): boolean {
  return c.status === "OPEN" && c.startsAt <= now && now <= c.endsAt;
}

export type LinkState = "VALID" | "NOT_STARTED" | "EXPIRED" | "REVOKED" | "SUSPENDED";

export function linkState(
  link: { revokedAt: Date | null },
  c: CampaignWindow,
  serviceEnabled: boolean,
  now = new Date(),
): LinkState {
  if (link.revokedAt) return "REVOKED";
  if (!serviceEnabled) return "SUSPENDED";
  if (c.status === "DRAFT" || now < c.startsAt) return "NOT_STARTED";
  if (now > linkDeadline(c)) return "EXPIRED";
  return "VALID";
}
