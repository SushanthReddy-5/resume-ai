import { NextRequest, NextResponse } from "next/server";
import { requireJobHunter } from "../../../../lib/job-hunter-access";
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
  if (process.env.VERCEL === "1" && !quota.shared) return NextResponse.json({ error: "AI request protection is temporarily unavailable." }, { status: 503 });
  if (!quota.allowed) return NextResponse.json({ error: "Career AI limit reached. Try again shortly." }, { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } });

  try {
    const raw = await request.text();

    if (raw.length > 60000) {
      return NextResponse.json(
        { error: "Request is too large." },
        { status: 413 }
      );
    }

    const body = JSON.parse(raw);

    for (const field of ["message", "resumeText", "jobDescription"] as const) {
      if (body[field] !== undefined && typeof body[field] !== "string") {
        return NextResponse.json({ error: `Invalid ${field} value.` }, { status: 400 });
      }
    }

    const action = String(body.action || "chat");
    const message = String(body.message || "").trim();
    if (message.length > 12000 || String(body.resumeText || "").length > 30000 || String(body.jobDescription || "").length > 30000) {
      return NextResponse.json({ error: "Career request context is too large." }, { status: 413 });
    }

    if (!allowedActions.has(action) || !message) {
      return NextResponse.json(
        { error: "Enter a valid career request." },
        { status: 400 }
      );
    }

    if (action === "search") {
      const requirements = await understandJobSearch(message);

      return NextResponse.json({
        success: true,
        action,
        requirements,
      });
    }

    const rawHistory: unknown[] = Array.isArray(body.history) ? body.history : [];
    const history = rawHistory
          .filter((item): item is { role: "user" | "assistant"; content: string } => {
            if (!item || typeof item !== "object") return false;
            const candidate = item as Record<string, unknown>;
            return (candidate.role === "user" || candidate.role === "assistant") && typeof candidate.content === "string";
          })
          .slice(-10)
          .map((item) => ({
            role: item.role,
            content: item.content.slice(0, 3000),
          }));

    const answer = await careerAssistant(
      action as CareerAction,
      message,
      String(body.resumeText || ""),
      String(body.jobDescription || ""),
      history
    );

    return NextResponse.json({
      success: true,
      action,
      answer,
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process the AI request. Please try again." },
      { status: 500 }
    );
  }
}
