import { NextRequest, NextResponse } from "next/server";
import Razorpay from "razorpay";
import crypto from "crypto";
import { createClient } from "@/utils/supabase/server";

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
        { error: "Payment configuration missing." },
        { status: 500 }
      );
    }

    // Correct Razorpay subscription signature order
    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(`${razorpay_payment_id}|${razorpay_subscription_id}`)
      .digest("hex");

    const receivedBuffer = Buffer.from(razorpay_signature, "hex");
    const expectedBuffer = Buffer.from(expectedSignature, "hex");

    if (
      receivedBuffer.length !== expectedBuffer.length ||
      !crypto.timingSafeEqual(receivedBuffer, expectedBuffer)
    ) {
      return NextResponse.json(
        { error: "Invalid subscription signature." },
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
      payment.status !== "captured" ||
      payment.amount !== 59900 ||
      payment.currency !== "INR" ||
      subscription.id !== razorpay_subscription_id ||
      subscription.plan_id !== "plan_U6Mhp8ZVcW3EAD" ||
      subscription.notes?.user_id !== user.id ||
      subscription.notes?.product !== "resumeai_job_hunter" ||
      !["active", "authenticated"].includes(subscription.status)
    ) {
      return NextResponse.json(
        {
          error: "Subscription payment could not be verified.",
          subscription_status: subscription.status,
          payment_status: payment.status,
        },
        { status: 400 }
      );
    }

    // Update the subscription record
    const { error: subscriptionError } = await supabase
      .from("job_hunter_subscriptions")
      .update({
        status: subscription.status,
        paid_count: subscription.paid_count || 0,
        total_count: subscription.total_count || 1200,
        current_start: subscription.current_start || null,
        current_end: subscription.current_end || null,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", user.id)
      .eq("razorpay_subscription_id", razorpay_subscription_id);

    if (subscriptionError) {
      console.error("SUBSCRIPTION UPDATE ERROR:", subscriptionError);

      return NextResponse.json(
        { error: "Unable to save subscription status." },
        { status: 500 }
      );
    }

    // Grant Job Hunter access
    const { error: entitlementError } = await supabase
      .from("user_entitlements")
      .upsert(
        {
          user_id: user.id,
          product: "job_hunter",
          status: "active",
          razorpay_payment_id,
          razorpay_subscription_id,
        },
        { onConflict: "user_id,product" }
      );

    if (entitlementError) {
      console.error("JOB HUNTER ENTITLEMENT ERROR:", entitlementError);

      return NextResponse.json(
        { error: "Payment verified, but Job Hunter access could not be saved." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      hasAccess: true,
      subscription_status: subscription.status,
      message: "Job Hunter successfully activated.",
    });
  } catch (error: any) {
    console.error("JOB HUNTER VERIFICATION ERROR:", error);

    return NextResponse.json(
      {
        error:
          error?.error?.description ||
          error?.message ||
          "Subscription verification failed.",
      },
      { status: 500 }
    );
  }
}