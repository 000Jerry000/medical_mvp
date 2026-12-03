import { verifyStripeSignature } from "@/lib/webhooks";
import { handleStripeEvent } from "@/server/billing";
import { processOnce } from "@/server/events";

/**
 * POST /api/webhooks/stripe — 決済イベントの受信（将来機能。STRIPE_WEBHOOK_SECRET 設定時のみ有効）。
 * 署名を検証し、同じイベントは 1 回だけ処理する。処理失敗時は 500 を返し Stripe の再送で再処理させる。
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return new Response("Not Found", { status: 404 });
  const payload = await req.text();
  if (!verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    return Response.json({ error: "invalid signature" }, { status: 400 });
  }
  const event = JSON.parse(payload) as { id: string; type: string; data: { object: Record<string, unknown> } };
  try {
    const out = await processOnce("stripe", event.id, event.type, () => handleStripeEvent(event));
    return Response.json({ received: true, duplicate: out.duplicate, status: out.status, result: out.result });
  } catch (e) {
    console.error("[stripe] event failed", event.id, e);
    return Response.json({ error: "processing failed" }, { status: 500 });
  }
}
