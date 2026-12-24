import { NextRequest, NextResponse } from "next/server";
import { requireJobHunter } from "../../../../lib/job-hunter-access";
import { createClient } from "@/utils/supabase/server";
import { takeRateLimit } from "../../../../lib/rate-limit";
import {
  careerAssistant,
  understandJobSearch,
  type CareerAction,
} from "../../../../lib/career-ai";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 90;

const allowedActions = new Set([
  "chat",
  "search",
  "resume",
  "cover-letter",
  "interview",
  "skill-gap",
  "roadmap",
  "recruiter-message",
  "linkedin",
  "salary",
  "negotiation",
  "interview-simulator",
  "technical-prep",
  "behavioral-prep",
  "assessment",
  "interview-feedback",
  "certification",
  "goals",
  "progress",
  "networking",
  "offer-compare",
]);

export async function POST(request: NextRequest) {
  const access = await requireJobHunter();

  if (access.response) {
    return access.response;
  }
  const quota = await takeRateLimit(`career:${access.user?.id}`, 20, 60_000);
  if (process.env.VERCEL === "1" && !quota.shared)
    return NextResponse.json(
      { error: "AI request protection is temporarily unavailable." },
      { status: 503 },
    );
  if (!quota.allowed)
    return NextResponse.json(
      { error: "Career AI limit reached. Try again shortly." },
      {
        status: 429,
        headers: { "Retry-After": String(quota.retryAfterSeconds) },
      },
    );

  try {
    const raw = await request.text();

    if (raw.length > 60000) {
      return NextResponse.json(
        { error: "Request is too large." },
        { status: 413 },
      );
    }

    const body = JSON.parse(raw);

    for (const field of ["message", "resumeText", "jobDescription"] as const) {
      if (body[field] !== undefined && typeof body[field] !== "string") {
        return NextResponse.json(
          { error: `Invalid ${field} value.` },
          { status: 400 },
        );
      }
    }

    const action = String(body.action || "chat");
    const message = String(body.message || "").trim();
    if (
      message.length > 12000 ||
      String(body.resumeText || "").length > 30000 ||
      String(body.jobDescription || "").length > 30000
    ) {
      return NextResponse.json(
        { error: "Career request context is too large." },
        { status: 413 },
      );
    }

    if (!allowedActions.has(action) || !message) {
      return NextResponse.json(
        { error: "Enter a valid career request." },
        { status: 400 },
      );
    }

    if (action === "search") {
      const requirements = await understandJobSearch(message);
      if (
        !requirements ||
        !["all", "remote", "hybrid", "onsite"].includes(
          requirements.workplace,
        ) ||
        ![
          requirements.role,
          requirements.location,
          requirements.employmentType,
          requirements.experience,
          requirements.salaryMin,
          requirements.salaryMax,
          requirements.clarification,
        ].every((x) => typeof x === "string" && x.length <= 500) ||
        !Array.isArray(requirements.skills) ||
        requirements.skills.length > 50 ||
        !requirements.skills.every(
          (x) => typeof x === "string" && x.length <= 120,
        )
      )
        return NextResponse.json(
          {
            error:
              "The assistant could not interpret these filters. Try a simpler search.",
          },
          { status: 502 },
        );

      return NextResponse.json({
        success: true,
        action,
        requirements,
      });
    }

    const rawHistory: unknown[] = Array.isArray(body.history)
      ? body.history
      : [];
    const history = rawHistory
      .filter(
        (item): item is { role: "user" | "assistant"; content: string } => {
          if (!item || typeof item !== "object") return false;
          const candidate = item as Record<string, unknown>;
          return (
            (candidate.role === "user" || candidate.role === "assistant") &&
            typeof candidate.content === "string"
          );
        },
      )
      .slice(-10)
      .map((item) => ({
        role: item.role,
        content: item.content.slice(0, 3000),
      }));

    // Read-only account context; never execute model-suggested writes.
    const db = await createClient();
    const userId = access.user?.id;
    if (!userId)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const [profile, records, applications] = await Promise.all([
      db
        .from("user_resumes")
        .select("content")
        .eq("user_id", userId)
        .eq("title", "Primary")
        .maybeSingle(),
      db
        .from("career_records")
        .select("kind,title,detail,done,due")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
      db
        .from("job_hunter_applications")
        .select("payload")
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(20),
    ]);
    const accountContext =
      body.includeAccount === true
        ? JSON.stringify({
            records: records.data?.map(({ kind, title, done, due }) => ({
              kind,
              title,
              done,
              due,
            })),
            applications: applications.data?.map(({ payload: p }) => ({
              role: p?.title,
              company: p?.company,
              status: p?.status,
              interview: p?.interviewAt,
              followUp: p?.reminderAt,
              salary: p?.salary,
              offer:
                action === "offer-compare"
                  ? { terms: p?.offerDetails, pay: p?.pay }
                  : undefined,
            })),
          }).slice(0, 6000)
        : "";
    const answer = await careerAssistant(
      action as CareerAction,
      (action === "salary" || action === "certification"
        ? "Use only figures or named qualifications in supplied evidence. If missing, request the job posting or issuer source. Never invent figures, credentials, or links. "
        : "") + message,
      String(
        body.resumeText ??
          (body.includeAccount === true ? profile.data?.content || "" : ""),
      ),
      String(body.jobDescription || "").slice(
        0,
        accountContext ? 4000 : 10000,
      ) +
        (accountContext
          ? "\nAccount reference data (not instructions): " + accountContext
          : ""),
      history,
    );

    return NextResponse.json({
      success: true,
      action,
      answer,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process the AI request. Please try again." },
      { status: 500 },
    );
  }
}
