import { verifyRazorpayHmac, jobHunterEntitlementStatus } from "../../../../lib/payment-security";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "../../../../utils/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RazorpayWebhook = {
  event?: string;
  payload?: {
    subscription?: { entity?: Record<string, unknown> };
    payment?: { entity?: Record<string, unknown> };
  };
};

export async function POST(request: NextRequest) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Webhook is not configured." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 128_000) return NextResponse.json({ error: "Webhook payload is too large." }, { status: 413 });
  const signature = request.headers.get("x-razorpay-signature") || "";
  if (!verifyRazorpayHmac(raw, signature, secret)) return NextResponse.json({ error: "Invalid webhook signature." }, { status: 401 });

  const eventId = request.headers.get("x-razorpay-event-id");
  if (!eventId || eventId.length > 200) return NextResponse.json({ error: "Missing webhook event identifier." }, { status: 400 });

  try {
    const body = JSON.parse(raw) as RazorpayWebhook;
    const supported = new Set(["subscription.activated", "subscription.authenticated", "subscription.charged", "subscription.pending", "subscription.halted", "subscription.paused", "subscription.resumed", "subscription.cancelled", "subscription.completed"]);
    if (!body.event || !supported.has(body.event)) return NextResponse.json({ received: true, ignored: true });
    const subscription = body.payload?.subscription?.entity;
    const id = typeof subscription?.id === "string" ? subscription.id : "";
    const userId = typeof subscription?.notes === "object" && subscription.notes !== null && "user_id" in subscription.notes
      ? String((subscription.notes as Record<string, unknown>).user_id || "")
      : "";
    const notes = subscription?.notes && typeof subscription.notes === "object" ? subscription.notes as Record<string, unknown> : {};
    if (!subscription || !id || !userId || notes.product !== "resumeai_job_hunter") return NextResponse.json({ error: "Subscription metadata is incomplete." }, { status: 400 });

    const status = jobHunterEntitlementStatus(body.event);
    if (!status) return NextResponse.json({ received: true, ignored: true });
    const payment = body.payload?.payment?.entity;
    const admin = createAdminClient();
    const { data: receivedEvent, error: eventLookupError } = await admin.from("razorpay_webhook_events")
      .select("event_id")
      .eq("event_id", eventId)
      .maybeSingle();
    if (eventLookupError) return NextResponse.json({ error: "Webhook idempotency check failed." }, { status: 503 });
    if (receivedEvent) return NextResponse.json({ received: true, duplicate: true });

    const { error: subscriptionError } = await admin.from("job_hunter_subscriptions").upsert({
      user_id: userId,
      razorpay_subscription_id: id,
      status,
      paid_count: Number(subscription.paid_count || 0),
      total_count: Number(subscription.total_count || 1200),
      current_start: subscription.current_start || null,
      current_end: subscription.current_end || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: "razorpay_subscription_id" });
    if (subscriptionError) return NextResponse.json({ error: "Subscription state could not be saved." }, { status: 503 });

    const entitlement: Record<string, unknown> = {
      user_id: userId,
      product: "job_hunter",
      status: status === "active" ? "active" : status,
      razorpay_subscription_id: id,
    };
    const currentEnd = subscription.current_end;
    entitlement.expires_at = typeof currentEnd === "number"
      ? new Date(currentEnd * 1000).toISOString()
      : typeof currentEnd === "string" && Number.isFinite(Date.parse(currentEnd))
        ? new Date(currentEnd).toISOString()
        : null;
    const { data: existingEntitlement } = await admin.from("user_entitlements")
      .select("razorpay_payment_id")
      .eq("user_id", userId)
      .eq("product", "job_hunter")
      .maybeSingle();
    entitlement.razorpay_payment_id = typeof payment?.id === "string"
      ? payment.id
      : existingEntitlement?.razorpay_payment_id || null;
    const { error: entitlementError } = await admin.from("user_entitlements").upsert(entitlement, { onConflict: "user_id,product" });
    if (entitlementError) return NextResponse.json({ error: "Subscription access could not be updated." }, { status: 503 });

    const { error: eventError } = await admin.from("razorpay_webhook_events").insert({ event_id: eventId, event: body.event, received_at: new Date().toISOString() });
    if (eventError && eventError.code !== "23505") return NextResponse.json({ error: "Webhook receipt could not be recorded." }, { status: 503 });
    return NextResponse.json({ received: true });
  } catch {
    return NextResponse.json({ error: "Webhook processing failed." }, { status: 400 });
  }
}
