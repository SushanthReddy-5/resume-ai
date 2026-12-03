import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { createClient } from "../../../../utils/supabase/server";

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
  } catch (error: any) {
    console.error("JOB HUNTER SUBSCRIPTION ERROR:", error);

    return NextResponse.json(
      {
        error:
          error?.error?.description ||
          error?.message ||
          "Unable to create subscription.",
      },
      { status: 500 }
    );
  }
}