import { NextRequest, NextResponse } from "next/server";
import { requireJobHunter } from "@/lib/job-hunter-access";
import { createClient } from "@/utils/supabase/server";
import { takeRateLimit } from "@/lib/rate-limit";
import { validRecord } from "@/lib/career-records";
export const dynamic = "force-dynamic";
async function context() {
  const access = await requireJobHunter();
  if (!access.user || access.response)
    return {
      error:
        access.response ??
        NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    } as const;
  const quota = await takeRateLimit(`records:${access.user.id}`, 60, 60000);
  if (!quota.allowed)
    return {
      error: NextResponse.json(
        { error: "Please retry shortly" },
        { status: 429 },
      ),
    } as const;
  return { db: await createClient(), user: access.user.id } as const;
}
export async function GET() {
  const c = await context();
  if ("error" in c) return c.error;
  const { data, error } = await c.db
    .from("career_records")
    .select("id,kind,title,detail,done,due")
    .eq("user_id", c.user)
    .order("created_at", { ascending: false })
    .limit(500);
  return error
    ? NextResponse.json(
        { error: "Career records unavailable; check migration 006." },
        { status: 503 },
      )
    : NextResponse.json({ records: data });
}
export async function PUT(request: NextRequest) {
  const c = await context();
  if ("error" in c) return c.error;
  try {
    const raw = await request.text();
    if (raw.length > 20000)
      return NextResponse.json({ error: "Too large" }, { status: 413 });
    const v: unknown = JSON.parse(raw);
    if (!validRecord(v))
      return NextResponse.json({ error: "Invalid record" }, { status: 400 });
    const { id, kind, title, detail, done, due } = v;
    const { error } = await c.db
      .from("career_records")
      .upsert(
        { id, kind, title, detail, done, due, user_id: c.user },
        { onConflict: "user_id,id" },
      );
    return error
      ? NextResponse.json({ error: "Could not save record" }, { status: 503 })
      : NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
export async function DELETE(request: NextRequest) {
  const c = await context();
  if ("error" in c) return c.error;
  const id = request.nextUrl.searchParams.get("id");
  if (!id || !/^[0-9a-f-]{36}$/i.test(id))
    return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
  const { error } = await c.db
    .from("career_records")
    .delete()
    .eq("user_id", c.user)
    .eq("id", id);
  return error
    ? NextResponse.json({ error: "Could not delete record" }, { status: 503 })
    : NextResponse.json({ success: true });
}
