import { NextResponse } from "next/server";
import Razorpay from "razorpay";
import { createClient } from "../../../../utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  try {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      return NextResponse.json(
        { error: "Razorpay credentials are missing." },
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
        { error: "Please log in before subscribing." },
        { status: 401 }
      );
    }

    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const planId = "plan_U6Mhp8ZVcW3EAD";

    const subscription = await razorpay.subscriptions.create({
      plan_id: planId,
      total_count: 1200,
      quantity: 1,
      customer_notify: true,
      notes: {
        user_id: user.id,
        product: "resumeai_job_hunter",
      },
    });

    const { error: databaseError } = await supabase
      .from("job_hunter_subscriptions")
      .insert({
        user_id: user.id,
        razorpay_subscription_id: subscription.id,
        razorpay_plan_id: planId,
        status: subscription.status || "created",
        paid_count: subscription.paid_count || 0,
        total_count: subscription.total_count || 1200,
        current_start: subscription.current_start || null,
        current_end: subscription.current_end || null,
      });

    if (databaseError) {
      console.error(
        "JOB HUNTER DATABASE INSERT ERROR:",
        databaseError
      );

      return NextResponse.json(
        {
          error:
            "Subscription was created, but saving its database record failed.",
        },
        { status: 500 }
      );
    }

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
