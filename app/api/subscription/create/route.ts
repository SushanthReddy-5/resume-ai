import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { createClient } from "../../../../utils/supabase/server";
import { takeRateLimit } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please log in before subscribing." },
        { status: 401 }
      );
    }

    const quota = await takeRateLimit(`subscription-create:${user.id}`, 3, 60_000);
    if (process.env.VERCEL === "1" && !quota.shared) return NextResponse.json({ error: "Subscription protection is temporarily unavailable." }, { status: 503 });
    if (!quota.allowed) return NextResponse.json({ error: "Too many subscription attempts. Try again shortly." }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

    const { data: entitlement, error: entitlementError } = await supabase
      .from("user_entitlements")
      .select("status, expires_at")
      .eq("user_id", user.id)
      .eq("product", "job_hunter")
      .maybeSingle();

    if (entitlementError) {
      return NextResponse.json({ error: "Unable to verify existing subscription." }, { status: 503 });
    }
    if (entitlement && ["active", "cancelled"].includes(entitlement.status) && (!entitlement.expires_at || new Date(entitlement.expires_at).getTime() > Date.now())) {
      return NextResponse.json({ error: "Job Hunter is already active for this account." }, { status: 409 });
    }

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Razorpay credentials are missing." },
        { status: 500 }
      );
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const subscription = await razorpay.subscriptions.create({
      plan_id: "plan_U6Mhp8ZVcW3EAD",
      total_count: 1200,
      quantity: 1,
      customer_notify: true,
      notes: {
        user_id: user.id,
        product: "resumeai_job_hunter",
      },
    });

    return NextResponse.json({
      success: true,
      subscription_id: subscription.id,
      subscription_status: subscription.status,
      short_url: subscription.short_url,
      key_id: keyId,
    });
  } catch (error: unknown) {
    console.error("JOB HUNTER SUBSCRIPTION ERROR:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message :
          "Unable to create subscription.",
      },
      { status: 500 }
    );
  }
}
