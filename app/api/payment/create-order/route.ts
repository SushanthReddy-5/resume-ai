import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { createClient } from "../../../../utils/supabase/server";
import { takeRateLimit } from "../../../../lib/rate-limit";

export const runtime = "nodejs";

export async function POST() {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      console.error("Razorpay environment variables are missing.");

      return NextResponse.json(
        { error: "Razorpay credentials are missing." },
        { status: 500 }
      );
    }

    if (
      !keyId.startsWith("rzp_test_") &&
      !keyId.startsWith("rzp_live_")
    ) {
      return NextResponse.json(
        { error: "Invalid Razorpay Key ID configuration." },
        { status: 500 }
      );
    }

    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please log in again before purchasing." },
        { status: 401 }
      );
    }

    const quota = await takeRateLimit(`single-order:${user.id}`, 5, 60_000);
    if (process.env.VERCEL === "1" && !quota.shared) return NextResponse.json({ error: "Order protection is temporarily unavailable." }, { status: 503 });
    if (!quota.allowed) return NextResponse.json({ error: "Too many order attempts. Try again shortly." }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

    const { data: existingPurchase, error: purchaseLookupError } = await supabase
      .from("purchases")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "verified")
      .eq("amount", 19900)
      .eq("currency", "INR")
      .limit(1)
      .maybeSingle();

    if (purchaseLookupError) {
      return NextResponse.json({ error: "Unable to verify existing purchase." }, { status: 503 });
    }
    const { data: existingEntitlement, error: entitlementLookupError } = await supabase
      .from("user_entitlements")
      .select("status")
      .eq("user_id", user.id)
      .eq("product", "single_application")
      .maybeSingle();
    if (entitlementLookupError) {
      return NextResponse.json({ error: "Unable to verify existing access." }, { status: 503 });
    }
    if (existingPurchase || existingEntitlement?.status === "active") {
      return NextResponse.json({ error: "Single Application is already unlocked for this account." }, { status: 409 });
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const order = await razorpay.orders.create({
      amount: 19900,
      currency: "INR",
      receipt: `resumeai_${Date.now()}`,
      notes: {
        user_id: user.id,
        product: "single_application",
      },
    });

    return NextResponse.json({
      order_id: order.id,
      amount: order.amount,
      currency: order.currency,
      key_id: keyId,
    });
  } catch (error: unknown) {
    console.error("RAZORPAY CREATE ORDER ERROR:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message :
          "Unable to create payment order.",
      },
      { status: 500 }
    );
  }
}
