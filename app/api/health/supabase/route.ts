import { NextResponse } from "next/server";
import { createAdminClient } from "../../../../utils/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Confirms the server-only Supabase connection without returning stored data. */
export async function GET() {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("job_search_cache").select("cache_key").limit(0);
    if (error) throw error;
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Supabase service is unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
