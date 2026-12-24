import { NextResponse } from "next/server";
import { requireJobHunter } from "@/lib/job-hunter-access";
import { createClient } from "@/utils/supabase/server";
export const dynamic = "force-dynamic";
export async function GET() {
  const access = await requireJobHunter();
  if (access.response || !access.user)
    return (
      access.response ??
      NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    );
  const db = await createClient();
  const { data, error } = await db
    .from("application_history")
    .select("application_id,status,occurred_at")
    .eq("user_id", access.user.id)
    .order("occurred_at", { ascending: false })
    .limit(1000);
  return error
    ? NextResponse.json(
        { error: "History unavailable; check migration 007." },
        { status: 503 },
      )
    : NextResponse.json({ events: data });
}
