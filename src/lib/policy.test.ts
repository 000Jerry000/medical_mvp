import { describe, expect, it } from "vitest";
import { canCorrectEmployeeEmail, canResendExamLink, canManageFollowUp, canViewGroupAnalysis, canViewIndividualResult, canViewSubmissionStatus, type Actor, type ResponseScope } from "./policy";

const resp = (o: Partial<ResponseScope> = {}): ResponseScope => ({
  companyId: "c1",
  campaignId: "k1",
  employeeId: "e1",
  consentToShare: false,
  interviewRequested: false,
  ...o,
});

const implementer: Actor = { id: "u1", role: "IMPLEMENTER", companyIds: ["c1"] };
const staff: Actor = { id: "u2", role: "STAFF", companyIds: ["c1"] };
const otherStaff: Actor = { id: "u3", role: "STAFF", companyIds: ["c2"] };
const admin: Actor = { id: "u4", role: "SYSTEM_ADMIN", companyIds: [] };
const self: Actor = { id: "u5", role: "EMPLOYEE", companyIds: [], employeeId: "e1", campaignId: "k1" };
const colleague: Actor = { id: "u6", role: "EMPLOYEE", companyIds: [], employeeId: "e2", campaignId: "k1" };

describe("個人結果の閲覧権限（安衛法66条の10・指針）", () => {
  it("本人は自分の結果のみ閲覧できる", () => {
    expect(canViewIndividualResult(self, resp())).toBe(true);
    expect(canViewIndividualResult(colleague, resp())).toBe(false);
  });

  it("個人専用 URL は発行対象の実施回の結果にしか使えない", () => {
    expect(canViewIndividualResult({ ...self, campaignId: "k0" }, resp())).toBe(false);
    expect(canViewIndividualResult({ ...self, campaignId: null }, resp())).toBe(false);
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

describe("個人専用 URL・メールアドレス", () => {
  it("URL の再送は担当者と運営管理者のみ（受検者・他テナントは不可）", () => {
    expect(canResendExamLink(staff, "c1")).toBe(true);
    expect(canResendExamLink(implementer, "c1")).toBe(true);
    expect(canResendExamLink(admin, "c1")).toBe(true);
    expect(canResendExamLink(otherStaff, "c1")).toBe(false);
    expect(canResendExamLink(self, "c1")).toBe(false);
  });

  it("実施事務従事者がアドレスを直せるのは未回答の受検者のみ", () => {
    expect(canCorrectEmployeeEmail(staff, "c1", undefined)).toBe(true);
    expect(canCorrectEmployeeEmail(staff, "c1", "NOT_STARTED")).toBe(true);
    expect(canCorrectEmployeeEmail(staff, "c1", "IN_PROGRESS")).toBe(false);
    expect(canCorrectEmployeeEmail(staff, "c1", "SUBMITTED")).toBe(false);
    expect(canCorrectEmployeeEmail(otherStaff, "c1", "NOT_STARTED")).toBe(false);
    expect(canCorrectEmployeeEmail(implementer, "c1", "NOT_STARTED")).toBe(false);
    expect(canCorrectEmployeeEmail(admin, "c1", "SUBMITTED")).toBe(true);
  });
});
