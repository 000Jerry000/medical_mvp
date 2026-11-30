import { describe, expect, it } from "vitest";
import { canManageFollowUp, canViewGroupAnalysis, canViewIndividualResult, canViewSubmissionStatus, type Actor, type ResponseScope } from "./policy";

const resp = (o: Partial<ResponseScope> = {}): ResponseScope => ({
  companyId: "c1",
  employeeId: "e1",
  consentToShare: false,
  interviewRequested: false,
  ...o,
});

const implementer: Actor = { id: "u1", role: "IMPLEMENTER", companyIds: ["c1"] };
const staff: Actor = { id: "u2", role: "STAFF", companyIds: ["c1"] };
const otherStaff: Actor = { id: "u3", role: "STAFF", companyIds: ["c2"] };
const admin: Actor = { id: "u4", role: "SYSTEM_ADMIN", companyIds: [] };
const self: Actor = { id: "u5", role: "EMPLOYEE", companyIds: [], employeeId: "e1" };
const colleague: Actor = { id: "u6", role: "EMPLOYEE", companyIds: [], employeeId: "e2" };

describe("個人結果の閲覧権限（安衛法66条の10・指針）", () => {
  it("本人は自分の結果のみ閲覧できる", () => {
    expect(canViewIndividualResult(self, resp())).toBe(true);
    expect(canViewIndividualResult(colleague, resp())).toBe(false);
  });

  it("担当の実施者は同意がなくても閲覧できる", () => {
    expect(canViewIndividualResult(implementer, resp())).toBe(true);
    expect(canViewIndividualResult(implementer, resp({ companyId: "c2" }))).toBe(false);
  });

  it("実施事務従事者は本人同意がない限り閲覧できない", () => {
    expect(canViewIndividualResult(staff, resp())).toBe(false);
    expect(canViewIndividualResult(staff, resp({ consentToShare: true }))).toBe(true);
  });

  it("面接指導の申出は同意とみなす", () => {
    expect(canViewIndividualResult(staff, resp({ interviewRequested: true }))).toBe(true);
  });

  it("同意があっても他テナントの担当者は閲覧できない", () => {
    expect(canViewIndividualResult(otherStaff, resp({ consentToShare: true }))).toBe(false);
  });

  it("システム運営管理者は個人結果を閲覧できない", () => {
    expect(canViewIndividualResult(admin, resp({ consentToShare: true }))).toBe(false);
  });
});

describe("その他の権限", () => {
  it("受検状況・集団分析は担当の実施者・実施事務従事者のみ", () => {
    expect(canViewSubmissionStatus(staff, "c1")).toBe(true);
    expect(canViewSubmissionStatus(otherStaff, "c1")).toBe(false);
    expect(canViewSubmissionStatus(admin, "c1")).toBe(false);
    expect(canViewGroupAnalysis(implementer, "c1")).toBe(true);
    expect(canViewGroupAnalysis(self, "c1")).toBe(false);
  });

  it("面接指導ステータスの記録は実施者のみ", () => {
    expect(canManageFollowUp(implementer, "c1")).toBe(true);
    expect(canManageFollowUp(staff, "c1")).toBe(false);
  });
});
