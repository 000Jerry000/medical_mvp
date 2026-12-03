/**
 * 契約状態に応じたサービス提供可否（純粋関数）。
 * 決済 Webhook 等で contractStatus が変わると、ここでの判定を通じて全機能に反映される。
 */
import { PLANS, type ContractStatus, type PlanCode } from "./constants";

/** 受検・メール送信・実施回作成ができる契約状態 */
export function isServiceEnabled(status: string): boolean {
  return status === "TRIAL" || status === "ACTIVE" || status === "PAST_DUE";
}

export function seatsRemaining(seatLimit: number | null, used: number): number {
  return seatLimit == null ? Number.POSITIVE_INFINITY : Math.max(0, seatLimit - used);
}

export function defaultSeats(plan: string): number | null {
  return plan in PLANS ? PLANS[plan as PlanCode].seats : null;
}

/** Stripe の subscription.status → 本システムの契約状態 */
export function contractStatusFromStripe(status: string): ContractStatus | null {
  switch (status) {
    case "trialing":
      return "TRIAL";
    case "active":
      return "ACTIVE";
    case "past_due":
    case "unpaid":
      return "PAST_DUE";
    case "paused":
      return "SUSPENDED";
    case "canceled":
    case "incomplete_expired":
      return "CANCELED";
    default:
      return null; // incomplete など: 状態を変えない
  }
}
