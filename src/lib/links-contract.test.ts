import { describe, expect, it } from "vitest";
import { isAnswerable, linkDeadline, linkState, type CampaignWindow } from "./campaign";
import { contractStatusFromStripe, defaultSeats, isServiceEnabled, seatsRemaining } from "./contract";
import { hashToken, isWellFormedToken, randomToken } from "./tokens";

const D = (s: string) => new Date(s);
const camp = (o: Partial<CampaignWindow> = {}): CampaignWindow => ({
  status: "OPEN",
  startsAt: D("2027-04-01T00:00:00+09:00"),
  endsAt: D("2027-04-30T23:59:59+09:00"),
  resultGraceDays: 0,
  ...o,
});
const live = { revokedAt: null };

describe("個人専用 URL の有効期間", () => {
  it("実施期間中のみ回答できる", () => {
    expect(isAnswerable(camp(), D("2027-04-15T12:00:00+09:00"))).toBe(true);
    expect(isAnswerable(camp(), D("2027-03-31T23:59:00+09:00"))).toBe(false);
    expect(isAnswerable(camp(), D("2027-05-01T00:00:00+09:00"))).toBe(false);
    expect(isAnswerable(camp({ status: "CLOSED" }), D("2027-04-15T12:00:00+09:00"))).toBe(false);
  });

  it("実施期間の終了と同時に URL は自動で無効になる（猶予 0 日）", () => {
    expect(linkState(live, camp(), true, D("2027-04-30T23:59:00+09:00"))).toBe("VALID");
    expect(linkState(live, camp(), true, D("2027-05-01T00:00:01+09:00"))).toBe("EXPIRED");
  });

  it("猶予日数を設定すると、終了後も結果閲覧のため URL が使える", () => {
    const c = camp({ resultGraceDays: 7 });
    expect(linkDeadline(c).toISOString()).toBe(D("2027-05-07T23:59:59+09:00").toISOString());
    expect(linkState(live, c, true, D("2027-05-07T12:00:00+09:00"))).toBe("VALID");
    expect(isAnswerable(c, D("2027-05-07T12:00:00+09:00"))).toBe(false); // 回答はできない
    expect(linkState(live, c, true, D("2027-05-08T00:00:01+09:00"))).toBe("EXPIRED");
  });

  it("開始前・再発行済み・契約停止中は使えない", () => {
    expect(linkState(live, camp(), true, D("2027-03-31T12:00:00+09:00"))).toBe("NOT_STARTED");
    expect(linkState(live, camp({ status: "DRAFT" }), true, D("2027-04-15T12:00:00+09:00"))).toBe("NOT_STARTED");
    expect(linkState({ revokedAt: D("2027-04-10T00:00:00Z") }, camp(), true, D("2027-04-15T12:00:00+09:00"))).toBe("REVOKED");
    expect(linkState(live, camp(), false, D("2027-04-15T12:00:00+09:00"))).toBe("SUSPENDED");
  });

  it("トークンは 256 bit・URL 安全で、DB にはハッシュのみ保存する", () => {
    const t = randomToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(isWellFormedToken(t)).toBe(true);
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).not.toContain(t);
    expect(isWellFormedToken("../../etc/passwd")).toBe(false);
    expect(new Set(Array.from({ length: 1000 }, () => randomToken())).size).toBe(1000);
  });
});

describe("契約状態・人数枠", () => {
  it("停止・解約ではサービスを提供しない（支払遅延は猶予）", () => {
    expect(["TRIAL", "ACTIVE", "PAST_DUE"].every(isServiceEnabled)).toBe(true);
    expect(["SUSPENDED", "CANCELED"].some(isServiceEnabled)).toBe(false);
  });

  it("人数枠の残数", () => {
    expect(seatsRemaining(50, 42)).toBe(8);
    expect(seatsRemaining(50, 60)).toBe(0);
    expect(seatsRemaining(null, 999)).toBe(Number.POSITIVE_INFINITY);
    expect(defaultSeats("LIGHT")).toBe(20);
    expect(defaultSeats("UNKNOWN")).toBeNull();
  });

  it("Stripe の契約状態を対応付ける", () => {
    expect(contractStatusFromStripe("active")).toBe("ACTIVE");
    expect(contractStatusFromStripe("trialing")).toBe("TRIAL");
    expect(contractStatusFromStripe("past_due")).toBe("PAST_DUE");
    expect(contractStatusFromStripe("unpaid")).toBe("PAST_DUE");
    expect(contractStatusFromStripe("canceled")).toBe("CANCELED");
    expect(contractStatusFromStripe("incomplete")).toBeNull();
  });
});
