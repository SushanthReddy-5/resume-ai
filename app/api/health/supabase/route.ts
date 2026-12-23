import { NextResponse } from "next/server";
import { createAdminClient } from "../../../../utils/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Confirms the server-only Supabase connection without returning stored data. */
export async function GET() {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("job_search_cache").select("cache_key").limit(0);
    if (error) {
      console.error("Supabase health query failed", { code: error.code });
      throw error;
    }
    return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const diagnostic = error as { name?: unknown; code?: unknown; status?: unknown };
    console.error("Supabase health client failed", {
      name: typeof diagnostic?.name === "string" ? diagnostic.name : "unknown",
      code: typeof diagnostic?.code === "string" ? diagnostic.code : undefined,
      status: typeof diagnostic?.status === "number" ? diagnostic.status : undefined,
    });
    return NextResponse.json(
      { ok: false, error: "Supabase service is unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
