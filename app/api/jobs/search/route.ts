import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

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
  experience?: string;
};

const clean = (v: unknown) =>
  typeof v === "string" || typeof v === "number"
    ? String(v).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
    : "";

const norm = (v: string) =>
  v.toLowerCase().replace(/[^a-z0-9+#.]+/g, " ").trim();

async function expandRole(role: string): Promise<string[]> {
  try {
    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen2.5:7b",
        stream: false,
        format: "json",
        prompt: `You are a job search query expansion engine.

User requested job role: "${role}"

Generate up to 5 alternative search queries that find genuinely relevant vacancies.

Rules:
- Include the original role.
- Include equivalent job titles and common industry terminology.
- Include relevant specializations only when genuinely equivalent.
- Do not include unrelated careers.
- Do not invent skills or certifications.
- Return JSON only:
{"queries":["query1","query2"]}`,
      }),
      signal: AbortSignal.timeout(30000),
    });

    if (!response.ok) return [role];

    const data = await response.json();
    const parsed = JSON.parse(data.response || "{}");
    const queries = Array.isArray(parsed.queries) ? parsed.queries : [];

    return [...new Set([role, ...queries.map(clean).filter(Boolean)])].slice(0, 5);
  } catch {
    return [role];
  }
}

function roleRelevance(job: Job, role: string): boolean {
  const requested = norm(role);
  const title = norm(job.title);
  const description = norm(job.description);

  if (title.includes(requested)) return true;

  const terms = requested.split(" ").filter((w) => w.length > 1);

  if (terms.length && terms.every((w) => title.includes(w))) {
    return true;
  }

  return terms.length > 0 && terms.every((w) => description.includes(w));
}

/**
 * Determines the country associated with a requested city.
 * Uses AI so locations are not restricted to a hardcoded city list.
 */
async function getCountryForLocation(location: string): Promise<string> {
  if (!location || ["india", "anywhere", "worldwide"].includes(norm(location))) {
    return norm(location);
  }

  try {
    const response = await fetch("http://localhost:11434/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "qwen2.5:7b",
        stream: false,
        format: "json",
        prompt: `Identify the country for this location: "${location}".
Return only JSON: {"country":"country name"}.
If the location is a country, return that country.
If uncertain, return {"country":""}.`,
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) return "";

    const data = await response.json();
    const parsed = JSON.parse(data.response || "{}");

    return norm(clean(parsed.country));
  } catch {
    return "";
  }
}

function locationMatches(
  job: Job,
  requested: string,
  country: string
): boolean {
  const target = norm(requested);

  if (!target || ["anywhere", "worldwide"].includes(target)) {
    return true;
  }

  const location = norm(job.location);

  if (location.includes(target)) {
    return true;
  }

  // Remote jobs available throughout the requested country.
  if (
    job.remote &&
    country &&
    location.includes(country)
  ) {
    return true;
  }

  // Remote jobs available globally.
  if (
    job.remote &&
    /worldwide|anywhere|global|all countries|work from anywhere/i.test(
      job.location
    )
  ) {
    return true;
  }

  return false;
}

function typeMatches(job: Job, type: string): boolean {
  if (type === "all") return true;
  if (type === "remote") return job.remote;
  if (type === "hybrid") return /hybrid/i.test(job.jobType);
  if (type === "onsite") {
    return !job.remote && !/hybrid/i.test(job.jobType);
  }

  return true;
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  const role = (params.get("role") || "").trim();
  const location = (params.get("location") || "").trim();
  const type = (params.get("type") || "all").toLowerCase();

  if (!role) {
    return NextResponse.json(
      { error: "Enter a job role.", jobs: [] },
      { status: 400 }
    );
  }

  const country = await getCountryForLocation(location);

  const city =
    ["india", "anywhere", "worldwide"].includes(norm(location))
      ? ""
      : location;

  const queries = await expandRole(role);

  const headers = {
    Accept: "application/json",
    "User-Agent": "ResumeAI-JobHunter/1.0",
  };

  const providerStatus: Record<string, string> = {};
  const jobs: Job[] = [];

  async function getJSON(
    name: string,
    url: string,
    method: "GET" | "POST" = "GET"
  ) {
    try {
      const response = await fetch(url, {
        method,
        headers: {
          ...headers,
          ...(method === "POST"
            ? { "Content-Type": "application/json" }
            : {}),
        },
        ...(method === "POST"
          ? {
              body: JSON.stringify({
                query: role,
                city,
                page: 1,
              }),
            }
          : {}),
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        providerStatus[name] = `HTTP ${response.status}`;
        return null;
      }

      providerStatus[name] = "Connected";
      return await response.json();
    } catch (error) {
      providerStatus[name] =
        error instanceof Error ? error.message : "Connection failed";
      return null;
    }
  }

  const tasks: Promise<void>[] = [];

  // Arbeitnow
  tasks.push(
    (async () => {
      const data = await getJSON(
        "Arbeitnow",
        "https://www.arbeitnow.com/api/job-board-api"
      );

      for (const item of data?.data || []) {
        jobs.push({
          id: `arbeitnow-${item.slug || item.url}`,
          title: clean(item.title),
          company: clean(item.company_name),
          location: clean(item.location),
          description: clean(item.description),
          url: clean(item.url),
          source: "Arbeitnow",
          jobType: clean((item.job_types || []).join(" ")),
          salary: "",
          remote: Boolean(item.remote),
        });
      }
    })()
  );

  // Remotive and JobsForce India
  for (const query of queries) {
    tasks.push(
      (async () => {
        const data = await getJSON(
          `Remotive (${query})`,
          `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}`
        );

        for (const item of data?.jobs || []) {
          jobs.push({
            id: `remotive-${item.id}`,
            title: clean(item.title),
            company: clean(item.company_name),
            location: clean(item.candidate_required_location),
            description: clean(item.description),
            url: clean(item.url),
            source: "Remotive",
            jobType: clean(item.job_type),
            salary: clean(item.salary),
            remote: true,
          });
        }
      })()
    );

    tasks.push(
      (async () => {
        const url =
          `https://jobsforceindia.com/api/public/v1/jobs?q=${encodeURIComponent(query)}` +
          `&city=${encodeURIComponent(city)}&per_page=20`;

        const data = await getJSON(`JobsForce India (${query})`, url);

        for (const item of data?.results || []) {
          const loc = item.location || {};
          const mode = clean(item.work_mode);

          jobs.push({
            id: `jobsforce-${item.id}`,
            title: clean(item.title),
            company: clean(item.hiring?.display || item.hiring?.name),
            location: [
              clean(loc.city),
              clean(loc.state),
              clean(loc.country),
            ]
              .filter(Boolean)
              .join(", "),
            description: clean(item.summary),
            url: clean(item.apply_url || item.url),
            source: "JobsForce India",
            jobType: `${clean(item.job_type)} ${mode}`,
            salary: clean(item.salary?.label),
            remote:
              Boolean(loc.remote) || mode.toLowerCase() === "remote",
            experience: clean(item.experience?.label),
          });
        }
      })()
    );
  }

  // Youth4work
  tasks.push(
    (async () => {
      const data = await getJSON(
        "Youth4work",
        "https://mcp.youth4work.com/api/v1/public/tools/search_jobs",
        "POST"
      );

      for (const item of data?.results || []) {
        jobs.push({
          id: `youth4work-${item.id}`,
          title: clean(item.title),
          company: clean(item.company),
          location: clean(item.city || item.location),
          description: clean(item.description || item.summary),
          url: clean(item.apply_url || item.url),
          source: "Youth4work",
          jobType: clean(item.job_type || item.type),
          salary: clean(item.salary),
          remote: /remote/i.test(
            clean(item.type || item.location)
          ),
        });
      }
    })()
  );

  await Promise.all(tasks);

  const unique = Array.from(
    new Map(
      jobs
        .filter((job) => job.url && job.title)
        .map((job) => [job.url, job])
    ).values()
  );

  const filtered = unique.filter(
    (job) =>
      roleRelevance(job, role) &&
      locationMatches(job, location, country) &&
      typeMatches(job, type)
  );

  return NextResponse.json({
    jobs: filtered.slice(0, 100),
    total: filtered.length,
    queries,
    sources: [...new Set(filtered.map((job) => job.source))],
    providerStatus,
    search: {
      role,
      location,
      type,
    },
    message: filtered.length
      ? "Relevant jobs found."
      : "No sufficiently relevant matching vacancies were found.",
  });
}