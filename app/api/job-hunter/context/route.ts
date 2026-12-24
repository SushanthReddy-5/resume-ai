import { NextRequest, NextResponse } from "next/server";
import { createClient } from "../../../../utils/supabase/server";
import { requireJobHunter } from "../../../../lib/job-hunter-access";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function getContext() {
  const access = await requireJobHunter();
  if (access.response || !access.user) return { response: access.response || NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  return { user: access.user, supabase: await createClient() };
}

function validMode(mode: string) {
  return /^[a-z-]{1,60}$/.test(mode);
}

export async function GET(request: NextRequest) {
  const context = await getContext();
  if ("response" in context) return context.response;
  const mode = request.nextUrl.searchParams.get("mode") || "chat";
  const title = request.nextUrl.searchParams.get("title") || "Primary";
  if (title.length > 80) return NextResponse.json({error:"Invalid profile title"},{status:400});
  if (!validMode(mode)) return NextResponse.json({ error: "Invalid conversation mode." }, { status: 400 });

  const [resumeResult, conversationResult, profiles] = await Promise.all([
    context.supabase.from("user_resumes").select("title, content, updated_at").eq("user_id", context.user.id).eq("title", title).maybeSingle(),
    context.supabase.from("job_hunter_conversations").select("messages, updated_at").eq("user_id", context.user.id).eq("mode", mode).maybeSingle(),
    context.supabase.from("user_resumes").select("title").eq("user_id",context.user.id).order("title").limit(100),
  ]);
  if (resumeResult.error || conversationResult.error || profiles.error) return NextResponse.json({ error: "Career data is unavailable. Review and apply the career data migration." }, { status: 503 });
  return NextResponse.json({ profiles: profiles.data || [], resumeText: resumeResult.data?.content || "", messages: Array.isArray(conversationResult.data?.messages) ? conversationResult.data.messages : [] });
}

export async function PUT(request: NextRequest) {
  const context = await getContext();
  if ("response" in context) return context.response;

  try {
    const raw = await request.text();
    if (raw.length > 100000) return NextResponse.json({ error: "Career data update is too large." }, { status: 413 });
    const body = JSON.parse(raw) as { resumeText?: unknown; title?: unknown; mode?: unknown; messages?: unknown };
    const mode = typeof body.mode === "string" ? body.mode : "chat";
    if (!validMode(mode)) return NextResponse.json({ error: "Invalid conversation mode." }, { status: 400 });

    if (body.resumeText !== undefined) {
      const title = body.title === undefined ? "Primary" : body.title;
      if (typeof title !== "string" || !title.trim() || title.length > 80) return NextResponse.json({error:"Invalid profile title"},{status:400});
      if (typeof body.resumeText !== "string" || body.resumeText.length > 90000) return NextResponse.json({ error: "Resume text is invalid or too large." }, { status: 400 });
      const { error } = await context.supabase.from("user_resumes").upsert({ user_id: context.user.id, title: title.trim(), content: body.resumeText, updated_at: new Date().toISOString() }, { onConflict: "user_id,title" });
      if (error) return NextResponse.json({ error: "Could not save the resume profile." }, { status: 503 });
    }

    if (body.messages !== undefined) {
      if (!Array.isArray(body.messages) || body.messages.length > 30) return NextResponse.json({ error: "Conversation history is invalid." }, { status: 400 });
      const messages = body.messages.filter((item): item is { role: "user" | "assistant"; content: string } => {
        if (!item || typeof item !== "object") return false;
        const value = item as Record<string, unknown>;
        return (value.role === "user" || value.role === "assistant") && typeof value.content === "string";
      }).slice(-30).map(item => ({ role: item.role, content: item.content.slice(0, 5000) }));
      const { error } = await context.supabase.from("job_hunter_conversations").upsert({ user_id: context.user.id, mode, messages, updated_at: new Date().toISOString() }, { onConflict: "user_id,mode" });
      if (error) return NextResponse.json({ error: "Could not save conversation history." }, { status: 503 });
    }
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ error: "Invalid career data update." }, { status: 400 });
  }
}
