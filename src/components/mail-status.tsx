import { Badge, fmtDateTime } from "./ui";
import { MAIL_ERROR_STATUSES, MAIL_KIND_LABEL, MAIL_STATUS_LABEL } from "@/lib/constants";

/** 最新の送信メールの配信状況バッジ（不達・エラーは理由も表示） */
export function MailStatus({
  mail,
  emailStatus,
  emailStatusDetail,
}: {
  mail?: { kind: string; status: string; statusDetail: string | null; createdAt: Date } | null;
  emailStatus?: string;
  /** アドレスが不達になった理由（SES の診断コード等）。送信停止中のときに表示する */
  emailStatusDetail?: string | null;
}) {
  if (!mail) {
    return emailStatus && emailStatus !== "OK" ? <Badge tone="alert">不達アドレス</Badge> : <span className="text-xs text-gray-400">未送信</span>;
  }
  const error = MAIL_ERROR_STATUSES.includes(mail.status);
  return (
    <div className="leading-tight">
      <Badge tone={error ? "alert" : mail.status === "DELIVERED" ? "brand" : "gray"}>{MAIL_STATUS_LABEL[mail.status] ?? mail.status}</Badge>
      <span className="ml-1 text-[11px] text-gray-500">
        {MAIL_KIND_LABEL[mail.kind] ?? mail.kind}・{fmtDateTime(mail.createdAt)}
      </span>
      {error && mail.statusDetail && <p className="mt-0.5 max-w-xs text-[11px] text-alert-700">{mail.statusDetail}</p>}
      {emailStatus && emailStatus !== "OK" && emailStatusDetail && mail.statusDetail !== emailStatusDetail && (
        <p className="mt-0.5 max-w-xs text-[11px] text-alert-700">不達理由: {emailStatusDetail}</p>
      )}
    </div>
  );
}
