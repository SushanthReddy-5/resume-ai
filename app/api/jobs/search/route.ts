import { requireJobHunter } from "../../../../lib/job-hunter-access";
import { generateJSON } from "../../../../lib/ai";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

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
    const parsed = await generateJSON<{ queries: string[] }>({
      prompt: `Generate equivalent professional job titles for: ${JSON.stringify(role)}.

Rules:
- Support every profession and industry.
- Preserve experience and employment requirements.
- Return only genuinely equivalent job titles.
- Avoid ambiguous abbreviations.
- Do not add jobs, vacancies, openings or positions.
- Return JSON: {"queries":["title1","title2"]}`,
      temperature: 0.1,
    });

    const alternatives = Array.isArray(parsed.queries)
      ? parsed.queries.map(clean).filter(Boolean)
      : [];

    return [...new Set([role, ...alternatives])]
      .filter(q => q === role || norm(q).length >= 3)
      .slice(0, 5);
  } catch {
    return [role];
  }
}

function roleRelevance(job: Job, role: string): boolean {
  const requested = norm(role);
  const title = norm(job.title);
  const description = norm(job.description);

  if (!requested) return false;

  const containsPhrase = (text: string, phrase: string) =>
    (` ${text} `).includes(` ${phrase} `);

  if (containsPhrase(title, requested)) {
    return true;
  }

  const terms = requested.split(" ").filter(Boolean);

  if (
    terms.length > 1 &&
    terms.every((word) => containsPhrase(title, word))
  ) {
    return true;
  }

  if (requested.length < 3) {
    return false;
  }

  return containsPhrase(description, requested);
}

/**
 * Determines the country associated with a requested city.
 * Uses AI so locations are not restricted to a hardcoded city list.
 */
async function getCountryForLocation(location: string): Promise<string> {
  if (
    !location ||
    ["anywhere", "worldwide", "global", "any location",
     "all countries"].includes(norm(location))
  ) {
    return "";
  }

  try {
    const parsed = await generateJSON<{ country: string }>({
      prompt: `Identify the country containing this location:
${JSON.stringify(location)}

Support all countries, cities, towns and regions worldwide.
Return the standard English country name.
If ambiguous or uncertain, return an empty string.
Return JSON only: {"country":"country name"}`,
      temperature: 0,
    });

    return norm(clean(parsed.country));
  } catch {
    return "";
  }
}

function relevanceScore(
  job: Job,
  role: string,
  queries: string[]
): number {
  const title = norm(job.title);
  const description = norm(job.description);
  const requested = norm(role);

  let score = 0;

  if (title === requested) {
    score += 100;
  } else if (title.includes(requested)) {
    score += 80;
  }

  let alternativeScore = 0;

  for (const query of queries) {
    const q = norm(query);

    if (!q || q === requested) continue;

    if (title === q) {
      alternativeScore = Math.max(alternativeScore, 70);
    } else if (title.includes(q)) {
      alternativeScore = Math.max(alternativeScore, 50);
    }
  }

  score += alternativeScore;

  const words = requested.split(" ").filter(
    (word) => word.length > 1
  );

  for (const word of words) {
    if (title.includes(word)) score += 10;
    if (description.includes(word)) score += 2;
  }

  return score;
}
function locationMatches(
  job: Job,
  requested: string,
  country: string
): boolean {
  const normalizeLocation = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim();

  const target = normalizeLocation(requested);
  const actual = normalizeLocation(job.location || "");
  const nation = normalizeLocation(country || "");

  const worldwide = [
    "anywhere",
    "worldwide",
    "global",
    "any location",
    "all countries",
    "world wide"
  ];

  if (!target || worldwide.includes(target)) {
    return true;
  }

  if (!actual) return false;

  const contains = (text: string, phrase: string) =>
    Boolean(phrase) &&
    (` ${text} `).includes(` ${phrase} `);

  if (contains(actual, target)) {
    return true;
  }

  if (job.remote) {
    if (worldwide.includes(actual)) {
      return true;
    }

    if (nation && actual === nation) {
      return true;
    }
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
  const access = await requireJobHunter();

  if (access.response) {
    return access.response;
  }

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

  const [country, queries] = await Promise.all([getCountryForLocation(location), expandRole(role)]);

  const city =
    !location ||
    ["anywhere", "worldwide", "global", "any location", "all countries"].includes(norm(location)) ||
    (country && norm(location) === norm(country))
      ? ""
      : location;

  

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

  // JSearch international job provider
  if (process.env.RAPIDAPI_KEY) {
    tasks.push(
      (async () => {
        try {
          const host = "jsearch.p.rapidapi.com";

          const unrestricted =
            !location ||
            ["anywhere", "worldwide", "global",
             "any location", "all countries"].includes(norm(location));

          const regions = new Intl.DisplayNames(
            ["en"], { type: "region" }
          );

          let countryCode = "";

          for (let a = 65; a <= 90; a++) {
            for (let b = 65; b <= 90; b++) {
              const code = String.fromCharCode(a, b);

              if (
                country &&
                norm(regions.of(code) || "") === norm(country)
              ) {
                countryCode = code.toLowerCase();
                break;
              }
            }

            if (countryCode) break;
          }

          if (unrestricted || !countryCode) {
            providerStatus["JSearch"] =
              "Skipped: no specific country resolved";
            return;
          }

          const searchQuery = `${role} in ${location}`;

          const searchParams = new URLSearchParams({
            query: searchQuery,
            country: countryCode,
            num_pages: "1",
            date_posted: "all",
          });

          if (type === "remote") {
            searchParams.set("work_from_home", "true");
          }

          const response = await fetch(
            `https://${host}/search-v2?${searchParams}`,
            {
              headers: {
                Accept: "application/json",
                "X-RapidAPI-Key": process.env.RAPIDAPI_KEY!,
                "X-RapidAPI-Host": host,
              },
              cache: "no-store",
              signal: AbortSignal.timeout(40000),
            }
          );

          if (!response.ok) {
            providerStatus["JSearch"] =
              `HTTP ${response.status}`;
            return;
          }

          const data = await response.json();

          if (data.status !== "OK") {
            providerStatus["JSearch"] = "API response error";
            return;
          }

          providerStatus["JSearch"] = "Connected";

          for (const item of data?.data?.jobs || []) {
            const code = clean(item.job_country);

            const countryName = /^[a-z]{2}$/i.test(code)
              ? regions.of(code.toUpperCase()) || code
              : code;

            jobs.push({
              id: `jsearch-${item.job_id}`,
              title: clean(item.job_title),
              company: clean(item.employer_name),
              location: [
                clean(item.job_city),
                clean(item.job_state),
                countryName,
              ].filter(Boolean).join(", "),
              description: clean(item.job_description),
              url: clean(item.job_apply_link),
              source: "JSearch",
              jobType: clean(item.job_employment_type),
              salary: [
                clean(item.job_min_salary),
                clean(item.job_max_salary),
                clean(item.job_salary_currency),
                clean(item.job_salary_period),
              ].filter(Boolean).join(" "),
              remote: item.job_is_remote === true,
            });
          }
        } catch {
          providerStatus["JSearch"] =
            "Connection failed or timed out";
        }
      })()
    );
  } else {
    providerStatus["JSearch"] = "Not configured";
  }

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
      queries.some((query) => (norm(query) === norm(role) || norm(query).length >= 3) && roleRelevance(job, query)) &&
      locationMatches(job, location, country) &&
      typeMatches(job, type)
  );

  return NextResponse.json({
    jobs: filtered
      .sort(
        (a, b) =>
          relevanceScore(b, role, queries) -
          relevanceScore(a, role, queries)
      )
      .slice(0, 100),
    total: filtered.length,
    queries,
    sources: [...new Set(filtered.map((job) => job.source))],
    providerStatus,
    diagnostics: {
      totalRetrieved: jobs.length,
      afterDeduplication: unique.length,
      roleMatches: unique.filter((job) =>
        queries.some((query) => (norm(query) === norm(role) || norm(query).length >= 3) && roleRelevance(job, query))
      ).length,
      locationMatches: unique.filter((job) =>
        locationMatches(job, location, country)
      ).length,
      workplaceMatches: unique.filter((job) =>
        typeMatches(job, type)
      ).length,
      finalMatches: filtered.length,
      providerCounts: jobs.reduce<Record<string, number>>(
        (counts, job) => {
          counts[job.source] = (counts[job.source] || 0) + 1;
          return counts;
        },
        {}
      ),
    },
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