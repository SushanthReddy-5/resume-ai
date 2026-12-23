
import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { isCapturedPayment, verifyRazorpayHmac } from "../../../../lib/payment-security";
import { createClient } from "../../../../utils/supabase/server";
import { createAdminClient } from "../../../../utils/supabase/admin";
import { takeRateLimit } from "../../../../lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    // Verify logged-in user
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Please log in first." },
        { status: 401 }
      );
    }

    const quota = await takeRateLimit(`payment-verify:${user.id}`, 10, 60_000);
    if (process.env.VERCEL === "1" && !quota.shared) return NextResponse.json({ error: "Payment verification protection is temporarily unavailable." }, { status: 503 });
    if (!quota.allowed) return NextResponse.json({ error: "Too many verification attempts." }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;

    if (!key_id || !key_secret) {
      return NextResponse.json(
        { error: "Razorpay credentials missing." },
        { status: 500 }
      );
    }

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
        { error: "Payment details missing." },
        { status: 400 }
      );
    }

    // Verify payment signature
    if (!verifyRazorpayHmac(`${razorpay_order_id}|${razorpay_payment_id}`, razorpay_signature, key_secret)) {
      return NextResponse.json(
        { error: "Invalid payment signature." },
        { status: 400 }
      );
    }

    // Fetch payment and order directly from Razorpay
    const razorpay = new Razorpay({ key_id, key_secret });

    const payment = await razorpay.payments.fetch(razorpay_payment_id);
    const order = await razorpay.orders.fetch(razorpay_order_id);

    if (!isCapturedPayment(payment, 19900, razorpay_order_id) || order.notes?.product !== "single_application") {
      return NextResponse.json(
        { error: "Payment is not successfully captured." },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: priorPurchase, error: priorPurchaseError } = await admin
      .from("purchases")
      .select("user_id, status")
      .eq("razorpay_payment_id", razorpay_payment_id)
      .maybeSingle();

    if (priorPurchaseError) {
      return NextResponse.json({ error: "Unable to verify payment record." }, { status: 503 });
    }
    if (priorPurchase) {
      if (priorPurchase.user_id !== user.id || priorPurchase.status !== "verified") {
        return NextResponse.json({ error: "Payment is already associated with another or incomplete record." }, { status: 409 });
      }
      return NextResponse.json({ success: true, message: "Payment was already verified." });
    }

    // Confirm order belongs to logged-in user
    if (
      order.amount !== 19900 ||
      order.currency !== "INR" ||
      order.notes?.user_id !== user.id
    ) {
      return NextResponse.json(
        { error: "Order does not belong to this account." },
        { status: 403 }
      );
    }

    // Save verified purchase in Supabase
    const { error: insertError } = await admin
      .from("purchases")
      .insert({
        user_id: user.id,
        razorpay_order_id,
        razorpay_payment_id,
        amount: 19900,
        currency: "INR",
        status: "verified",
      });

    if (insertError) {
      console.error("Purchase save failed:", insertError);

      return NextResponse.json(
        { error: "Payment verified, but purchase could not be saved." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "Payment verified and purchase saved successfully!",
    });
  } catch (error) {
    console.error("Payment verification failed:", error);

    return NextResponse.json(
      { error: "Payment verification failed." },
      { status: 500 }
    );
  }
}
