import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { entitlementAllowsAccess } from "../../../../lib/payment-security";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { hasAccess: false, message: "Please log in." },
        { status: 401 }
      );
    }

    const { data: entitlement, error } = await supabase
      .from("user_entitlements")
      .select("status, expires_at")
      .eq("user_id", user.id)
      .eq("product", "job_hunter")
      .maybeSingle();

    if (error) {
      console.error("JOB HUNTER STATUS ERROR:", error);

      return NextResponse.json(
        { hasAccess: false, error: error.message },
        { status: 500 }
      );
    }

    const hasAccess = entitlement ? entitlementAllowsAccess(entitlement.status, entitlement.expires_at) : false;

    return NextResponse.json({
      hasAccess,
      status: entitlement?.status || "inactive",
      message: hasAccess
        ? "Job Hunter is activated."
        : "Job Hunter is not activated.",
    });
  } catch (error: unknown) {
    console.error("JOB HUNTER STATUS API ERROR:", error);

    return NextResponse.json(
      {
        hasAccess: false,
        error: error instanceof Error ? error.message : "Unable to check subscription status.",
      },
      { status: 500 }
    );
  }
}
