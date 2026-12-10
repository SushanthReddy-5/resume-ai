import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  description: string;
  url: string;
  source: string;
  jobType: string;
  salary: string;
  remote: boolean;
};

function parseJson(text: string): any {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");

  if (start === -1 || end === -1) {
    throw new Error("AI returned an invalid response.");
  }

  return JSON.parse(cleaned.slice(start, end + 1));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const resumeText = String(body.resumeText || "").trim();
    const jobs: Job[] = body.jobs;

    if (resumeText.length < 50) {
      return NextResponse.json(
        { error: "Analyze your resume on the homepage first." },
        { status: 400 }
      );
    }

    if (!Array.isArray(jobs) || jobs.length === 0) {
      return NextResponse.json(
        { error: "Search for jobs before matching." },
        { status: 400 }
      );
    }

    const selectedJobs = jobs.slice(0, 20);
    const results: any[] = [];

    for (let i = 0; i < selectedJobs.length; i += 5) {
      const batch = selectedJobs.slice(i, i + 5);

      const jobData = batch.map((job, index) => ({
        index,
        id: job.id,
        title: job.title,
        company: job.company,
        description: (job.description || "").slice(0, 2500),
        location: job.location,
      }));

      const prompt = `
You are an expert recruitment and resume-matching AI.
Compare the candidate's resume with each job description.
Support ANY industry, profession, role, and location.
Do not assume skills that are not supported by the resume.
Do not give high scores just because job titles are similar.
A missing required qualification should reduce the score.

CANDIDATE RESUME:
${resumeText.slice(0, 10000)}

JOBS:
${JSON.stringify(jobData)}

Return ONLY valid JSON:
{
  "matches": [
    {
      "index": 0,
      "score": 75,
      "matchReason": "Short explanation.",
      "matchedSkills": ["Skill 1"],
      "missingSkills": ["Skill 2"]
    }
  ]
}
Score from 0 to 100. Include one result for every job.
`;

      const aiResponse = await fetch("http://localhost:11434/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "qwen2.5:7b",
          prompt,
          stream: false,
          format: "json",
          options: { temperature: 0.1 },
        }),
        signal: AbortSignal.timeout(55000),
      });

      if (!aiResponse.ok) {
        throw new Error("Ollama could not process the job matches.");
      }

      const aiData = await aiResponse.json();
      const parsed = parseJson(aiData.response || "");
      const matches = Array.isArray(parsed.matches) ? parsed.matches : [];

      for (const match of matches) {
        const index = Number(match.index);

        if (!Number.isInteger(index) || index < 0 || index >= batch.length) {
          continue;
        }

        results.push({
          ...batch[index],
          matchScore: Math.max(0, Math.min(100, Number(match.score) || 0)),
          matchReason: String(match.matchReason || ""),
          matchedSkills: Array.isArray(match.matchedSkills) ? match.matchedSkills : [],
          missingSkills: Array.isArray(match.missingSkills) ? match.missingSkills : [],
        });
      }
    }

    const ranked = results.sort((a, b) => b.matchScore - a.matchScore);

    return NextResponse.json({
      success: true,
      total: ranked.length,
      jobs: ranked,
    });
  } catch (error) {
    console.error("Job matching error:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to match jobs." },
      { status: 500 }
    );
  }
}
