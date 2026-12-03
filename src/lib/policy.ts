/**
 * 権限ポリシー（単一の判断箇所）
 *
 * 労働安全衛生法第66条の10・ストレスチェック指針に基づく原則:
 *  - 個人の結果は実施者から本人に直接通知する。
 *  - 本人の同意なく、事業者（実施事務従事者を含む事業者側担当者）に個人の結果を提供してはならない。
 *    高ストレス該当の有無も「結果」に含まれる。
 *  - 面接指導の申出をした場合は、結果の事業者提供に同意したものとみなされる。
 *  - システム運営管理者は契約・アカウント管理のみを行い、個人結果にはアクセスしない。
 *  - 受検者は個人専用 URL（実施回ごとに発行）でのみ利用でき、その実施回のデータにしかアクセスできない。
 *  - 個人専用 URL は本人のメールアドレスにのみ送信する。誰の画面にも URL を表示しない
 *    （実施事務従事者が URL を入手すると、本人になりすまして結果を閲覧できてしまうため）。
 *
 * 画面・API・CSV 出力のすべてがこの関数群を通して判定する。
 */
import type { Role } from "./constants";

export type Actor = {
  id: string;
  role: Role;
  /** 担当企業 ID の一覧（実施者・実施事務従事者） */
  companyIds: string[];
  /** 受検者の場合の employeeId */
  employeeId?: string | null;
  /** 受検者の場合、個人専用 URL が対象とする実施回 */
  campaignId?: string | null;
};

export type ResponseScope = {
  companyId: string;
  campaignId: string;
  employeeId: string;
  consentToShare: boolean;
  interviewRequested: boolean;
};

export function hasCompanyAccess(actor: Actor, companyId: string): boolean {
  if (actor.role === "SYSTEM_ADMIN") return true; // 契約管理目的に限る（結果閲覧は別判定）
  if (actor.role === "IMPLEMENTER" || actor.role === "STAFF") return actor.companyIds.includes(companyId);
  return false;
}

/** 本人同意があるとみなせるか（明示の同意 or 面接指導の申出） */
export function employerMayReceive(r: Pick<ResponseScope, "consentToShare" | "interviewRequested">): boolean {
  return r.consentToShare || r.interviewRequested;
}

/** 個人結果（高ストレス該当有無を含む）を閲覧できるか */
export function canViewIndividualResult(actor: Actor, r: ResponseScope): boolean {
  switch (actor.role) {
    case "EMPLOYEE":
      return !!actor.employeeId && actor.employeeId === r.employeeId && !!actor.campaignId && actor.campaignId === r.campaignId;
    case "IMPLEMENTER":
      return actor.companyIds.includes(r.companyId);
    case "STAFF":
      return actor.companyIds.includes(r.companyId) && employerMayReceive(r);
    case "SYSTEM_ADMIN":
      return false;
  }
}

/** 受検状況（済／未受検）を閲覧できるか — 結果そのものではないため実施事務従事者も可 */
export function canViewSubmissionStatus(actor: Actor, companyId: string): boolean {
  return (actor.role === "IMPLEMENTER" || actor.role === "STAFF") && actor.companyIds.includes(companyId);
}

/** 集団分析（10人以上の集団の集計値）を閲覧できるか */
export function canViewGroupAnalysis(actor: Actor, companyId: string): boolean {
  return (actor.role === "IMPLEMENTER" || actor.role === "STAFF") && actor.companyIds.includes(companyId);
}

/** 面接指導勧奨ステータス・対応メモを記録できるか（実施者のみ） */
export function canManageFollowUp(actor: Actor, companyId: string): boolean {
  return actor.role === "IMPLEMENTER" && actor.companyIds.includes(companyId);
}

/** 受検リマインドを送信できるか */
export function canSendReminder(actor: Actor, companyId: string): boolean {
  return (actor.role === "IMPLEMENTER" || actor.role === "STAFF") && actor.companyIds.includes(companyId);
}

/** 個人専用 URL の（再）送信を依頼できるか。URL 自体は誰にも表示せず、本人の登録アドレスにのみ送る。 */
export function canResendExamLink(actor: Actor, companyId: string): boolean {
  if (actor.role === "SYSTEM_ADMIN") return true;
  return (actor.role === "IMPLEMENTER" || actor.role === "STAFF") && actor.companyIds.includes(companyId);
}

/**
 * 受検者のメールアドレスを修正できるか。
 * - システム運営管理者: 常に可
 * - 実施事務従事者: 担当企業で、かつ当該実施回の回答がまだ始まっていない受検者のみ可。
 *   回答・結果が存在する受検者のアドレスを事業者側が書き換えられると、
 *   自分宛てに URL を送らせて結果や回答を閲覧できてしまうため。
 */
export function canCorrectEmployeeEmail(actor: Actor, companyId: string, responseStatus: string | null | undefined): boolean {
  if (actor.role === "SYSTEM_ADMIN") return true;
  if (actor.role !== "STAFF" || !actor.companyIds.includes(companyId)) return false;
  return !responseStatus || responseStatus === "NOT_STARTED";
}
