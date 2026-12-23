import { NextRequest, NextResponse } from "next/server";
import Razorpay from "razorpay";
import { isCapturedPayment, verifyRazorpayHmac } from "../../../../lib/payment-security";
import { createClient } from "@/utils/supabase/server";
import { takeRateLimit } from "../../../../lib/rate-limit";
import { createAdminClient } from "../../../../utils/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please log in." },
        { status: 401 }
      );
    }

    const quota = await takeRateLimit(`subscription-verify:${user.id}`, 10, 60_000);
    if (process.env.VERCEL === "1" && !quota.shared) return NextResponse.json({ error: "Verification protection is temporarily unavailable." }, { status: 503 });
    if (!quota.allowed) return NextResponse.json({ error: "Too many verification attempts." }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

    const {
      razorpay_subscription_id,
      razorpay_payment_id,
      razorpay_signature,
    } = await request.json();

    if (
      !razorpay_subscription_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return NextResponse.json(
        { error: "Missing Razorpay verification details." },
        { status: 400 }
      );
    }

    const secret = process.env.RAZORPAY_KEY_SECRET;
    const keyId = process.env.RAZORPAY_KEY_ID;

    if (!secret || !keyId) {
      return NextResponse.json(
        { error: "Razorpay configuration missing." },
        { status: 500 }
      );
    }

    if (!verifyRazorpayHmac(`${razorpay_payment_id}|${razorpay_subscription_id}`, razorpay_signature, secret)) {
      return NextResponse.json(
        { error: "Invalid payment signature." },
        { status: 400 }
      );
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: secret,
    });

    const [payment, subscription] = await Promise.all([
      razorpay.payments.fetch(razorpay_payment_id),
      razorpay.subscriptions.fetch(razorpay_subscription_id),
    ]);

    if (
      !isCapturedPayment(payment, 59900) ||
      subscription.id !== razorpay_subscription_id ||
      subscription.plan_id !== "plan_U6Mhp8ZVcW3EAD" ||
      !["active", "authenticated"].includes(subscription.status) ||
      subscription.notes?.user_id !== user.id ||
      subscription.notes?.product !== "resumeai_job_hunter"
    ) {
      return NextResponse.json(
        {
          error: "Payment verification failed.",
          payment_status: payment.status,
          subscription_status: subscription.status,
        },
        { status: 400 }
      );
    }

    // Save or update the subscription record.
    const subscriptionRecord = {
      user_id: user.id,
      razorpay_subscription_id,
      status: subscription.status,
      paid_count: subscription.paid_count || 0,
      total_count: subscription.total_count || 1200,
      current_start: subscription.current_start || null,
      current_end: subscription.current_end || null,
      updated_at: new Date().toISOString(),
    };

    const admin = createAdminClient();
    const { data: existing, error: lookupError } = await admin
      .from("job_hunter_subscriptions")
      .select("razorpay_subscription_id")
      .eq("user_id", user.id)
      .eq("razorpay_subscription_id", razorpay_subscription_id)
      .maybeSingle();

    if (lookupError) {
      console.error("SUBSCRIPTION LOOKUP ERROR:", lookupError);
      return NextResponse.json(
        { error: lookupError.message },
        { status: 500 }
      );
    }

    const subscriptionWrite = existing
      ? await admin
          .from("job_hunter_subscriptions")
          .update(subscriptionRecord)
          .eq("user_id", user.id)
          .eq("razorpay_subscription_id", razorpay_subscription_id)
      : await admin
          .from("job_hunter_subscriptions")
          .insert(subscriptionRecord);

    if (subscriptionWrite.error) {
      console.error("SUBSCRIPTION SAVE ERROR:", subscriptionWrite.error);
      return NextResponse.json(
        { error: subscriptionWrite.error.message },
        { status: 500 }
      );
    }

    // Grant Job Hunter access.
    const { error: entitlementError } = await admin
      .from("user_entitlements")
      .upsert(
        {
          user_id: user.id,
          product: "job_hunter",
          status: "active",
          razorpay_payment_id,
          razorpay_subscription_id,
          expires_at: typeof subscription.current_end === "number" ? new Date(subscription.current_end * 1000).toISOString() : null,
        },
        { onConflict: "user_id,product" }
      );

    if (entitlementError) {
      console.error("ENTITLEMENT SAVE ERROR:", entitlementError);
      return NextResponse.json(
        { error: entitlementError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      hasAccess: true,
      message: "Job Hunter successfully activated.",
    });
  } catch (error: unknown) {
    console.error("JOB HUNTER VERIFICATION ERROR:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message :
          "Subscription verification failed.",
      },
      { status: 500 }
    );
  }
}
