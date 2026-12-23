import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { isCapturedPayment, verifyRazorpayHmac } from "../../../lib/payment-security";
import { createClient } from "../../../utils/supabase/server";
import { takeRateLimit } from "../../../lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    // Authenticate the logged-in user
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 }
      );
    }

    const quota = await takeRateLimit(`single-verify:${user.id}`, 10, 60_000);
    if (process.env.VERCEL === "1" && !quota.shared) return NextResponse.json({ error: "Payment verification protection is temporarily unavailable." }, { status: 503 });
    if (!quota.allowed) return NextResponse.json({ error: "Too many verification attempts." }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

    // Receive Razorpay payment details
    const {
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = await request.json();

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return NextResponse.json(
        { error: "Missing payment details." },
        { status: 400 }
      );
    }

    // Get Razorpay credentials from environment variables
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Payment credentials missing." },
        { status: 500 }
      );
    }

    // Verify Razorpay payment signature
    if (!verifyRazorpayHmac(`${razorpay_order_id}|${razorpay_payment_id}`, razorpay_signature, keySecret)) {
      return NextResponse.json(
        { error: "Invalid payment signature." },
        { status: 400 }
      );
    }

    // Verify payment directly with Razorpay
    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const payment = await razorpay.payments.fetch(
      razorpay_payment_id
    );

    if (!isCapturedPayment(payment, 19900, razorpay_order_id)) {
      return NextResponse.json(
        { error: "Payment could not be verified." },
        { status: 400 }
      );
    }

    const { data: priorEntitlement, error: priorLookupError } = await supabase
      .from("user_entitlements")
      .select("user_id, status")
      .eq("razorpay_payment_id", razorpay_payment_id)
      .maybeSingle();

    if (priorLookupError) {
      return NextResponse.json({ error: "Unable to verify payment record." }, { status: 503 });
    }
    if (priorEntitlement) {
      if (priorEntitlement.user_id !== user.id || priorEntitlement.status !== "active") {
        return NextResponse.json({ error: "Payment is already associated with another or incomplete record." }, { status: 409 });
      }
      return NextResponse.json({ success: true, hasAccess: true, message: "Payment was already verified." });
    }

    // Verify the Razorpay order belongs to this user
    const order = await razorpay.orders.fetch(
      razorpay_order_id
    );

    if (
      order.amount !== 19900 ||
      order.currency !== "INR" ||
      order.notes?.user_id !== user.id ||
      order.notes?.product !== "single_application"
    ) {
      return NextResponse.json(
        { error: "Order details do not match." },
        { status: 400 }
      );
    }

    // Unlock the user's single application access in Supabase
    const { error: databaseError } = await supabase
      .from("user_entitlements")
      .upsert(
        {
          user_id: user.id,
          product: "single_application",
          status: "active",
          razorpay_payment_id: razorpay_payment_id,
        },
        {
          onConflict: "user_id,product",
        }
      );

    if (databaseError) {
      console.error("Supabase error:", databaseError);

      return NextResponse.json(
        {
          error: "Payment verified but access could not be saved.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      hasAccess: true,
      message: "Single Application unlocked successfully.",
    });

  } catch (error) {
    console.error("Payment verification error:", error);

    return NextResponse.json(
      { error: "Payment verification failed." },
      { status: 500 }
    );
  }
}
