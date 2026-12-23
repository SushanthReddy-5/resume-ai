import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { entitlementAllowsAccess } from "./payment-security";

export async function requireJobHunter() {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        user: null,
        response: NextResponse.json(
          { error: "Please log in first." },
          { status: 401 }
        ),
      };
    }

    const { data, error } = await supabase
      .from("user_entitlements")
      .select("status, expires_at")
      .eq("user_id", user.id)
      .eq("product", "job_hunter")
      .maybeSingle();

    if (error) {
      return {
        user: null,
        response: NextResponse.json(
          { error: "Unable to verify subscription." },
          { status: 503 }
        ),
      };
    }

    if (!data || !entitlementAllowsAccess(data.status, data.expires_at)) {
      return {
        user: null,
        response: NextResponse.json(
          { error: "An active Job Hunter subscription is required." },
          { status: 403 }
        ),
      };
    }

    return { user, response: null };
  } catch {
    return {
      user: null,
      response: NextResponse.json(
        { error: "Access verification unavailable." },
        { status: 503 }
      ),
    };
  }
}
