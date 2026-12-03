import "server-only";
/**
 * 決済サービス（Stripe）のイベント → 契約の自動発行・状態変更。
 *
 * 初期リリースでは決済を使わない（請求書払い）。STRIPE_WEBHOOK_SECRET を設定した時点で有効になる。
 * Stripe 側の Checkout Session に次の metadata を付けておくと、決済完了から
 * 「企業の登録 → 担当者アカウント発行 → パスワード設定メール送信」までが自動で行われる。
 *
 *   company_name   企業名（必須）
 *   contact_name   企業側担当者の氏名（必須）
 *   contact_email  企業側担当者のメールアドレス（省略時は Checkout の顧客メール）
 *   plan           LIGHT | STANDARD | PREMIUM（省略時 STANDARD）
 *   seats          契約人数枠（省略時はプランの既定値）
 *   partner_id     提携先 ID（社労士事務所・健診会社経由の場合）
 *   implementer_email 担当させる実施者のメールアドレス
 */
import { PLAN_CODES } from "@/lib/constants";
import { contractStatusFromStripe } from "@/lib/contract";
import { prisma } from "@/lib/db";
import { provisionCompany, setContractStatusBySubscription } from "./companies";

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

const str = (v: unknown) => (typeof v === "string" && v.length ? v : null);

export async function handleStripeEvent(event: StripeEvent): Promise<{ status: "PROCESSED" | "IGNORED"; result: unknown }> {
  const o = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      const md = (o.metadata ?? {}) as Record<string, string>;
      const details = (o.customer_details ?? {}) as { email?: string; name?: string };
      const subscriptionId = str(o.subscription);
      if (!md.company_name || !subscriptionId) return { status: "IGNORED", result: { reason: "metadata.company_name / subscription がないため対象外" } };
      const plan = PLAN_CODES.includes(md.plan as never) ? md.plan : "STANDARD";
      const contactEmail = md.contact_email || details.email;
      const out = await provisionCompany(
        {
          name: md.company_name,
          plan,
          seatLimit: md.seats ? Number(md.seats) : null,
          contractStatus: "ACTIVE",
          partnerId: md.partner_id || null,
          billing: { method: "STRIPE", customerId: str(o.customer), subscriptionId },
          contact: contactEmail ? { name: md.contact_name || details.name || "ご担当者", email: contactEmail } : null,
          implementerEmail: md.implementer_email || null,
        },
        { actorId: null, via: "WEBHOOK" },
      );
      return { status: "PROCESSED", result: { companyId: out.company.id, created: out.created, warnings: out.warnings } };
    }
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const id = str(o.id);
      const status = event.type === "customer.subscription.deleted" ? "CANCELED" : contractStatusFromStripe(String(o.status ?? ""));
      if (!id || !status) return { status: "IGNORED", result: { reason: "対象外の状態" } };
      const items = (o.items as { data?: { quantity?: number }[] } | undefined)?.data ?? [];
      const quantity = items[0]?.quantity;
      const periodEnd = typeof o.cancel_at === "number" ? new Date(o.cancel_at * 1000) : undefined;
      const out = await setContractStatusBySubscription(id, status, { ...(quantity ? { seatLimit: quantity } : {}), ...(periodEnd ? { contractEndsAt: periodEnd } : {}) });
      return out ? { status: "PROCESSED", result: { companyId: out.company.id, contractStatus: status } } : { status: "IGNORED", result: { reason: "該当する企業がありません" } };
    }
    case "invoice.payment_failed":
    case "invoice.paid": {
      const sub = str(o.subscription) ?? str((o.parent as { subscription_details?: { subscription?: string } } | undefined)?.subscription_details?.subscription);
      if (!sub) return { status: "IGNORED", result: { reason: "subscription なし" } };
      const company = await prisma.company.findUnique({ where: { billingSubscriptionId: sub } });
      if (!company) return { status: "IGNORED", result: { reason: "該当する企業がありません" } };
      if (event.type === "invoice.payment_failed") {
        await setContractStatusBySubscription(sub, "PAST_DUE");
        return { status: "PROCESSED", result: { companyId: company.id, contractStatus: "PAST_DUE" } };
      }
      if (company.contractStatus === "PAST_DUE") {
        await setContractStatusBySubscription(sub, "ACTIVE");
        return { status: "PROCESSED", result: { companyId: company.id, contractStatus: "ACTIVE" } };
      }
      return { status: "IGNORED", result: { reason: "状態変更なし" } };
    }
    default:
      return { status: "IGNORED", result: { reason: `未対応のイベント ${event.type}` } };
  }
}
