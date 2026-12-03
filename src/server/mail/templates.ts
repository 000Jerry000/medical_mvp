/**
 * メール文面（純粋関数）。
 * 個人専用 URL を含む本文は 2 通り作る: 送信用（URL あり）と記録用（URL を伏せ字）。
 */
export type ExamMailKind = "INVITATION" | "REMINDER" | "RESEND" | "INTERVIEW_GUIDE";

export type ExamMailInput = {
  kind: ExamMailKind;
  employeeName: string;
  companyName: string;
  campaignName: string;
  startsAt: string;
  endsAt: string;
  deadline: string;
  url: string;
  resendUrl: string;
  implementer: string;
  submitted: boolean;
  note?: string;
};

export const REDACTED_URL = "（個人専用URL — 記録時は伏せ字）";

export function examMail(m: ExamMailInput): { subject: string; text: string } {
  const subject = {
    INVITATION: `【${m.companyName}】ストレスチェック受検のご案内`,
    REMINDER: `【${m.companyName}】ストレスチェック受検のお願い（${m.endsAt}まで）`,
    RESEND: `【${m.companyName}】ストレスチェック 個人専用URLの再送信`,
    INTERVIEW_GUIDE: "【ストレスチェック】医師による面接指導のご案内",
  }[m.kind];

  const lead = {
    INVITATION: `${m.companyName}では、労働安全衛生法に基づくストレスチェック「${m.campaignName}」を実施します。\n下記のあなた専用URLから受検してください。ID・パスワードは不要です。`,
    REMINDER: `ストレスチェック「${m.campaignName}」の受検期限は ${m.endsAt} です。\nまだ受検が完了していない方は、下記のあなた専用URLからご回答をお願いします。`,
    RESEND: m.submitted
      ? `ご依頼により、ストレスチェック「${m.campaignName}」の個人専用URLを再送信します。\n受検は完了しています。下記URLから結果の確認・PDFの保存ができます。`
      : `ご依頼により、ストレスチェック「${m.campaignName}」の個人専用URLを再送信します。\n下記URLから受検できます（回答途中の場合は続きから再開できます）。`,
    INTERVIEW_GUIDE: `ストレスチェックの結果、あなたは医師による面接指導の対象となりました。\nご希望の場合は、下記URLから結果画面を開き「面接指導を申し出る」ボタンを押してください。`,
  }[m.kind];

  const text = [
    `${m.employeeName} 様`,
    "",
    lead,
    "",
    "■ あなた専用のURL（他の人に転送しないでください）",
    m.url,
    "",
    `■ 実施期間: ${m.startsAt} 〜 ${m.endsAt}`,
    m.kind === "INTERVIEW_GUIDE" ? null : "■ 所要時間: 約10〜15分。途中で中断しても、同じURLから続きを回答できます。",
    `■ このURLは ${m.deadline} に自動的に無効になります。結果のPDFは期限までに保存してください。`,
    m.note ? `\n${m.note}` : null,
    "",
    "※ストレスチェックの結果は、あなたの同意なく会社に提供されることはありません。",
    `※このメールを紛失した場合は、次のページから再送信できます: ${m.resendUrl}`,
    "",
    `実施者: ${m.implementer}`,
    "このメールは送信専用アドレスから送信しています。",
  ]
    .filter((l) => l !== null)
    .join("\n");

  return { subject, text };
}

export function accountMail(kind: "ACCOUNT_SETUP" | "PASSWORD_RESET", name: string, url: string, expiresAt: string, loginId: string) {
  if (kind === "ACCOUNT_SETUP") {
    return {
      subject: "【ストレスチェック クラウド】アカウント発行のお知らせ",
      text: `${name} 様\n\nストレスチェック クラウドの管理者アカウントを発行しました。\n下記URLからパスワードを設定してください（${expiresAt} まで有効・1回のみ使用可）。\n\n${url}\n\nログインID: ${loginId}\n\n心当たりがない場合は、このメールを破棄してください。`,
    };
  }
  return {
    subject: "【ストレスチェック クラウド】パスワード再設定のご案内",
    text: `${name} 様\n\nパスワード再設定の手続きを受け付けました。\n下記URLから新しいパスワードを設定してください（${expiresAt} まで有効・1回のみ使用可）。\n\n${url}\n\n心当たりがない場合は、このメールを破棄してください。パスワードは変更されません。`,
  };
}

/** 本文中の URL（個人専用 URL・設定用 URL）を伏せ字にする */
export function redact(text: string, secrets: string[]): string {
  return secrets.reduce((t, s) => (s ? t.split(s).join(REDACTED_URL) : t), text);
}
