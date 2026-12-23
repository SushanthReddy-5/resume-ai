import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../utils/supabase/server";
import { requireJobHunter } from "../../../../lib/job-hunter-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorizedClient() {
  const access = await requireJobHunter();
  if (access.response || !access.user) {
    return { response: access.response || NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  }
  return { user: access.user, supabase: await createClient() };
}

export async function GET() {
  const context = await authorizedClient();
  if ("response" in context) return context.response;

  const { data, error } = await context.supabase
    .from("job_hunter_applications")
    .select("id, payload, updated_at")
    .eq("user_id", context.user.id)
    .order("updated_at", { ascending: false })
    .limit(500);

  if (error) return NextResponse.json({ error: "Could not load your applications. Apply the tracker migration if needed." }, { status: 503 });
  return NextResponse.json({ applications: (data || []).map(row => ({ ...(row.payload || {}), recordId: row.id })) });
}

export async function POST(request: NextRequest) {
  const context = await authorizedClient();
  if ("response" in context) return context.response;

  try {
    const raw = await request.text();
    if (raw.length > 20000) return NextResponse.json({ error: "Application record is too large." }, { status: 413 });
    const body = JSON.parse(raw);
    const job = body?.job;
    if (!job || typeof job !== "object" || typeof job.id !== "string" || !job.id || typeof job.title !== "string" || typeof job.url !== "string") {
      return NextResponse.json({ error: "A valid job listing is required." }, { status: 400 });
    }
    const status = ["Saved", "Applied", "Interview", "Rejected", "Offer"].includes(body.status) ? body.status : "Saved";
    const payload = { ...job, status, savedAt: typeof body.savedAt === "string" ? body.savedAt : new Date().toISOString() };
    const { data: existing } = await context.supabase
      .from("job_hunter_applications")
      .select("id, payload")
      .eq("user_id", context.user.id)
      .filter("payload->>id", "eq", job.id)
      .limit(1)
      .maybeSingle();
    if (existing) return NextResponse.json({ application: { ...existing.payload, recordId: existing.id }, alreadySaved: true });
    const { data, error } = await context.supabase
      .from("job_hunter_applications")
      .insert({ user_id: context.user.id, payload, updated_at: new Date().toISOString() })
      .select("id, payload")
      .single();
    if (error) return NextResponse.json({ error: "Could not save this application." }, { status: 503 });
    return NextResponse.json({ application: { ...data.payload, recordId: data.id } }, { status: 201 });
  } catch {
    return NextResponse.json({ error: "Invalid application data." }, { status: 400 });
  }
}

export async function PATCH(request: NextRequest) {
  const context = await authorizedClient();
  if ("response" in context) return context.response;

  try {
    const body = await request.json();
    if (typeof body.id !== "string" || !body.id) return NextResponse.json({ error: "Application ID is required." }, { status: 400 });
    const { data: current, error: lookupError } = await context.supabase
      .from("job_hunter_applications")
      .select("payload")
      .eq("id", body.id)
      .eq("user_id", context.user.id)
      .maybeSingle();
    if (lookupError || !current) return NextResponse.json({ error: "Application not found." }, { status: 404 });

    if (body.delete === true) {
      const { error } = await context.supabase.from("job_hunter_applications").delete().eq("id", body.id).eq("user_id", context.user.id);
      if (error) return NextResponse.json({ error: "Could not remove application." }, { status: 503 });
      return NextResponse.json({ success: true });
    }

    const allowedStatuses = ["Saved", "Applied", "Interview", "Rejected", "Offer"];
    if (body.status !== undefined && !allowedStatuses.includes(body.status)) return NextResponse.json({ error: "Invalid application status." }, { status: 400 });
    const payload = {
      ...current.payload,
      ...(body.status ? { status: body.status } : {}),
      ...(typeof body.notes === "string" ? { notes: body.notes.slice(0, 5000) } : {}),
      ...(typeof body.interviewAt === "string" ? { interviewAt: body.interviewAt.slice(0, 40) } : {}),
      ...(typeof body.reminderAt === "string" ? { reminderAt: body.reminderAt.slice(0, 40) } : {}),
      ...(typeof body.offerDetails === "string" ? { offerDetails: body.offerDetails.slice(0, 5000) } : {}),
    };
    const { error } = await context.supabase.from("job_hunter_applications").update({ payload, updated_at: new Date().toISOString() }).eq("id", body.id).eq("user_id", context.user.id);
    if (error) return NextResponse.json({ error: "Could not update application." }, { status: 503 });
    return NextResponse.json({ success: true, application: { ...payload, recordId: body.id } });
  } catch {
    return NextResponse.json({ error: "Invalid application update." }, { status: 400 });
  }
}
