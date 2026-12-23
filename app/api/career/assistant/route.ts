import { NextRequest, NextResponse } from "next/server";
import { requireJobHunter } from "../../../../lib/job-hunter-access";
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
]);

export async function POST(request: NextRequest) {
  const access = await requireJobHunter();

  if (access.response) {
    return access.response;
  }

  try {
    const raw = await request.text();

    if (raw.length > 60000) {
      return NextResponse.json(
        { error: "Request is too large." },
        { status: 413 }
      );
    }

    const body = JSON.parse(raw);

    const action = String(body.action || "chat");
    const message = String(body.message || "").trim();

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

    const history = Array.isArray(body.history)
      ? body.history
          .filter((item: any) =>
            item &&
            ["user", "assistant"].includes(item.role) &&
            typeof item.content === "string"
          )
          .slice(-10)
          .map((item: any) => ({
            role: item.role,
            content: item.content.slice(0, 3000),
          }))
      : [];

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