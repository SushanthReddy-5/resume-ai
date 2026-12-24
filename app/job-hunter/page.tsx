"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ResumeBuilder, InterviewPractice, TrackerInsights, SavedSearchChecks } from "./components/WorkspaceTools";
import HistoryPanel from "./components/HistoryPanel";
import CareerRecords from "./components/CareerRecords";
import CareerStudio from "./components/CareerStudio";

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
  matchScore?: number;
  matchReason?: string;
  matchedSkills?: string[];
  missingSkills?: string[];
};

type TrackedJob = Job & {
  recordId: string;
  status: "Saved" | "Applied" | "Interview" | "Rejected" | "Offer";
  savedAt: string;
  notes?: string;
  interviewAt?: string;
  reminderAt?: string;
  offerDetails?: string;
};

const STATUSES = [
  "Saved",
  "Applied",
  "Interview",
  "Rejected",
  "Offer",
] as const;

export default function JobHunterPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  const [role, setRole] = useState("");
  const [location, setLocation] = useState("");
  const [type, setType] = useState("all");
  const [employment, setEmployment] = useState("");
  const [experience, setExperience] = useState("");
  const [salaryMin, setSalaryMin] = useState("");
  const [salaryMax, setSalaryMax] = useState("");
  const [resultPage, setResultPage] = useState(1);
  const [resultTotal, setResultTotal] = useState(0);
  const [resultHasMore, setResultHasMore] = useState(false);

  const [jobs, setJobs] = useState<Job[]>([]);
  const [tracked, setTracked] = useState<TrackedJob[]>([]);
  const [trackerLoading, setTrackerLoading] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const alertedReminders = useRef(new Set<string>());

  const [searching, setSearching] = useState(false);
  const [matching, setMatching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [matched, setMatched] = useState(false);

  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<"search" | "tracker" | "assistant" | "application" | "interview" | "development">(
    "search"
  );

  useEffect(() => {
    async function initialize() {
      try {
        const response = await fetch("/api/subscription/status", {
          cache: "no-store",
        });

        const data = await response.json();

        if (response.ok && data.hasAccess === true) {
          setAuthorized(true);
        } else {
          router.push("/");
          return;
        }
      } catch {
        router.push("/");
        return;
      } finally {
        setLoading(false);
      }

      const trackerResponse = await fetch("/api/job-hunter/applications", { cache: "no-store" });
      const trackerData = await trackerResponse.json();
      if (trackerResponse.ok) setTracked(Array.isArray(trackerData.applications) ? trackerData.applications : []);
      else setError(trackerData.error || "Could not load your application tracker.");
    }

    initialize();
  }, [router]);

  useEffect(() => {
    if (!remindersEnabled || typeof window === "undefined" || !("Notification" in window) || Notification.permission !== "granted") return;
    const check = () => {
      const now = Date.now();
      for (const application of tracked) {
        if (!application.reminderAt || !application.recordId) continue;
        const reminderTime = new Date(application.reminderAt).getTime();
        if (!Number.isFinite(reminderTime) || reminderTime > now || alertedReminders.current.has(application.recordId)) continue;
        alertedReminders.current.add(application.recordId);
        new Notification("ResumeAI follow-up reminder", {
          body: `${application.title} · ${application.company || "Company"}`,
          tag: `resumeai-${application.recordId}`,
        });
      }
    };
    check();
    const interval = window.setInterval(check, 30_000);
    return () => window.clearInterval(interval);
  }, [remindersEnabled, tracked]);

  async function enableBrowserReminders() {
    if (!("Notification" in window)) {
      setError("This browser does not support desktop notifications. Reminder dates remain visible in the tracker.");
      return;
    }
    const permission = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    if (permission === "granted") {
      setRemindersEnabled(true);
      setError("");
    } else {
      setError("Browser notifications are blocked. You can still review reminder dates in the tracker.");
    }
  }

  async function saveTrackerRequest(path: string, init: RequestInit) {
    setTrackerLoading(true);
    try {
      const response = await fetch(path, init);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save application.");
      const refreshed = await fetch("/api/job-hunter/applications", { cache: "no-store" });
      const refreshedData = await refreshed.json();
      if (refreshed.ok) setTracked(refreshedData.applications || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save application.");
    } finally {
      setTrackerLoading(false);
    }
  }

  const [naturalQuery, setNaturalQuery] = useState("");
  const [understanding, setUnderstanding] = useState(false);
  const [searchDetails, setSearchDetails] = useState("");

  async function smartSearch() {
    if (!naturalQuery.trim() || understanding) return;

    setUnderstanding(true);
    setError("");
    setSearchDetails("");

    try {
      const response = await fetch("/api/career/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "search",
          message: naturalQuery,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Unable to understand search.");
      }

      const requirements = data.requirements;

      if (!requirements?.role || requirements.clarification) {
        throw new Error(
          requirements?.clarification || "Please specify a job role."
        );
      }

      const nextRole = String(requirements.role);
      const nextLocation = String(requirements.location || "");

      const nextType = ["all", "remote", "hybrid", "onsite"]
        .includes(requirements.workplace)
        ? requirements.workplace
        : "all";
      const employmentMap: Record<string, string> = {
        "full time": "full_time", "full-time": "full_time", full_time: "full_time",
        "part time": "part_time", "part-time": "part_time", part_time: "part_time",
        contract: "contract", internship: "internship",
      };
      const nextEmployment = employmentMap[String(requirements.employmentType || "").toLowerCase()] || "";
      const nextExperience = String(requirements.experience || "");
      const nextSalaryMin = String(requirements.salaryMin || "");
      const nextSalaryMax = String(requirements.salaryMax || "");

      setRole(nextRole);
      setLocation(nextLocation);
      setType(nextType);
      setEmployment(nextEmployment);
      setExperience(nextExperience);
      setSalaryMin(nextSalaryMin);
      setSalaryMax(nextSalaryMax);

      setSearchDetails(
        [
          requirements.employmentType,
          requirements.experience,
          ...(Array.isArray(requirements.skills) ? requirements.skills : []),
        ].filter(Boolean).join(" | ")
      );

      await searchJobs(nextRole, nextLocation, nextType, 1, {
        employment: nextEmployment,
        experience: nextExperience,
        salaryMin: nextSalaryMin,
        salaryMax: nextSalaryMax,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI search failed.");
    } finally {
      setUnderstanding(false);
    }
  }

  async function searchJobs(searchRole = role, searchLocation = location, searchType = type, page = 1, filterOverrides?: { employment: string; experience: string; salaryMin: string; salaryMax: string }) {
    if (!searchRole.trim()) {
      setError("Enter a job role.");
      return;
    }

    setSearching(true);
    setError("");
    setSearched(false);
    setMatched(false);
    setJobs([]);

    try {
      const params = new URLSearchParams({
        role: searchRole.trim(),
        location: searchLocation.trim(),
        type: searchType,
        employment: filterOverrides?.employment ?? employment,
        experience: filterOverrides?.experience ?? experience,
        salaryMin: filterOverrides?.salaryMin ?? salaryMin,
        salaryMax: filterOverrides?.salaryMax ?? salaryMax,
        page: String(page),
      });

      const response = await fetch(
        `/api/jobs/search?${params}`,
        { cache: "no-store" }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Job search failed.");
      }

      setJobs(data.jobs || []);
      setResultPage(data.page || page);
      setResultTotal(data.total || 0);
      setResultHasMore(data.hasMore === true);
      setSearched(true);

      if (!data.jobs?.length) {
        setError("No matching jobs found. Try another role or location.");
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Job search failed."
      );
    } finally {
      setSearching(false);
    }
  }

  async function matchJobs() {

    if (!jobs.length) {
      setError("Search for jobs first.");
      return;
    }

    setMatching(true);
    setError("");

    try {
      const profile = await fetch("/api/job-hunter/context", {cache:"no-store"});
      const context = await profile.json();
      if (!profile.ok || !context.resumeText?.trim()) throw new Error("Save a Primary resume in Application Studio first.");
      const resumeText = context.resumeText;
      const response = await fetch("/api/jobs/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resumeText, jobs }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "AI matching failed.");
      }

      setJobs(data.jobs || []);
      setMatched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI matching failed.");
    } finally {
      setMatching(false);
    }
  }

  function addToTracker(job: Job) {
    if (tracked.some((item) => item.id === job.id)) {
      setError("This job is already in your tracker.");
      return;
    }

    void saveTrackerRequest("/api/job-hunter/applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job, status: "Saved" }),
    });
  }

  function updateStatus(id: string, status: TrackedJob["status"]) {
    void saveTrackerRequest("/api/job-hunter/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
  }

  function updateApplication(id: string, field: "notes" | "interviewAt" | "reminderAt" | "offerDetails", value: string) {
    void saveTrackerRequest("/api/job-hunter/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, [field]: value }),
    });
  }

  function removeFromTracker(id: string) {
    void saveTrackerRequest("/api/job-hunter/applications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, delete: true }),
    });
  }

  async function importLegacyTracker() {
    let legacy: TrackedJob[];
    try {
      legacy = JSON.parse(localStorage.getItem("jobhunter_tracker") || "[]");
      if (!Array.isArray(legacy) || legacy.length === 0) {
        setError("No browser-saved applications were found.");
        return;
      }
    } catch {
      setError("The browser-saved application data could not be read.");
      return;
    }
    if (!window.confirm(`Import ${legacy.length} browser-saved applications into this signed-in account? Existing browser data will be kept.`)) return;
    setTrackerLoading(true);
    try {
      for (const item of legacy.slice(0, 500)) {
        const response = await fetch("/api/job-hunter/applications", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ job: item, status: item.status, savedAt: item.savedAt }),
        });
        if (!response.ok) throw new Error("Some records could not be imported. Review the tracker before retrying.");
      }
      const response = await fetch("/api/job-hunter/applications", { cache: "no-store" });
      const data = await response.json();
      if (response.ok) setTracked(data.applications || []);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setTrackerLoading(false);
    }
  }

  const isTracked = (id: string) =>
    tracked.some((item) => item.id === id);

  const counts = {
    Saved: tracked.filter((job) => job.status === "Saved").length,
    Applied: tracked.filter((job) => job.status === "Applied").length,
    Interview: tracked.filter((job) => job.status === "Interview").length,
    Rejected: tracked.filter((job) => job.status === "Rejected").length,
    Offer: tracked.filter((job) => job.status === "Offer").length,
  };
  const companyCards = Array.from(new Map(jobs.filter(job => job.company.trim()).map(job => {
    const key = job.company.trim().toLowerCase();
    return [key, { name: job.company.trim(), listings: jobs.filter(item => item.company.trim().toLowerCase() === key) }];
  })).values());

  if (loading) {
    return (
      <main className="min-h-screen bg-[#080b14] flex items-center justify-center text-white">
        Checking subscription...
      </main>
    );
  }

  if (!authorized) return null;

  return (
    <main className="min-h-screen bg-[#080b14] text-white">
      <div className="max-w-6xl mx-auto px-5 py-10">
        <Link href="/" className="text-gray-400 hover:text-white text-sm">
          &#8592; Back to ResumeAI
        </Link>

        <header className="mt-8 mb-8 flex flex-wrap justify-between gap-4">
          <div>
            <p className="text-sm text-blue-400 font-semibold">
              RESUMEAI PREMIUM
            </p>
            <h1 className="text-4xl font-bold mt-2">Job Hunter</h1>
            <p className="text-gray-400 mt-2">
              Discover jobs and find your best career matches with AI.
            </p>
          </div>

          <span className="rounded-full border border-green-500/30 bg-green-500/10 px-4 py-2 text-sm text-green-400 h-fit">
            Job Hunter Active
          </span>
        </header>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-8">
          {STATUSES.map((status) => (
            <div
              key={status}
              className="rounded-xl border border-white/10 bg-[#111827] p-4"
            >
              <p className="text-gray-400 text-sm">{status}</p>
              <p className="text-2xl font-bold mt-2">
                {counts[status]}
              </p>
            </div>
          ))}
        </div>

                <nav className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
          {([
            ["search", "Job Discovery"],
            ["assistant", "AI Assistant"],
            ["application", "Application Studio"],
            ["interview", "Interview Studio"],
            ["development", "Career Development"],
            ["tracker", "Application Tracker"],
          ] as const).map(([tab, label]) => (
            <button
              key={tab} aria-pressed={activeTab===tab}
              onClick={() => {
                setActiveTab(tab);
                setError("");
              }}
              className={`rounded-xl border p-4 text-sm font-semibold ${
                activeTab === tab
                  ? "border-blue-500 bg-blue-600/20 text-blue-300"
                  : "border-white/10 bg-[#111827] text-gray-300"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        {(activeTab === "assistant" ||
          activeTab === "application" ||
          activeTab === "interview" ||
          activeTab === "development") && (
          <CareerStudio key={activeTab} mode={activeTab} />
        )}


        {activeTab === "development" && <CareerRecords />}
        {activeTab === "application" && <ResumeBuilder />}
        {activeTab === "interview" && <InterviewPractice />}
        {activeTab === "tracker" && <TrackerInsights items={tracked} />}
        {activeTab === "tracker" && <HistoryPanel key={JSON.stringify(tracked.map(x=>[x.recordId,x.status]))} />}
        {activeTab === "search" && <SavedSearchChecks />}

        {error && (
          <div className="rounded-lg border border-red-500/20 bg-red-500/10 p-4 text-red-300 mb-6">
            {error}
          </div>
        )}

        {activeTab === "search" && (
          <>

                        <section className="rounded-2xl border border-blue-500/30 bg-gradient-to-br from-blue-950/60 to-[#111827] p-6 mb-7">
              <h2 className="text-2xl font-bold">Find jobs with AI</h2>

              <p className="text-gray-400 text-sm mt-2">
                Describe your ideal job in natural language.
              </p>

              <textarea
                value={naturalQuery}
                onChange={e => setNaturalQuery(e.target.value)}
                placeholder="Find remote accounting internships in India, or mechanical engineering jobs in Germany..."
                rows={3}
                className="mt-4 w-full rounded-xl border border-white/10 bg-[#080b14] p-4 outline-none focus:border-blue-500"
              />

              <button
                onClick={smartSearch}
                disabled={understanding || searching || matching || !naturalQuery.trim()}
                className="mt-3 rounded-lg bg-blue-600 px-6 py-3 font-semibold disabled:opacity-50"
              >
                {understanding ? "AI is finding opportunities..." : "Search with AI"}
              </button>

              {searchDetails && (
                <p className="mt-3 text-xs text-gray-400">
                  Additional preferences detected: {searchDetails}.
                  These preferences are not yet enforced as filters.
                </p>
              )}
            </section>

<section className="rounded-2xl border border-white/10 bg-[#111827] p-6 mb-7">
              <h2 className="text-xl font-semibold mb-5">
                Search opportunities
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-2">
                    Job role
                  </label>
                  <input
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") searchJobs();
                    }}
                    placeholder="e.g. Python Developer"
                    className="w-full rounded-lg border border-white/10 bg-[#080b14] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-2">
                    Location
                  </label>
                  <input
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") searchJobs();
                    }}
                    placeholder="e.g. Hyderabad, London"
                    className="w-full rounded-lg border border-white/10 bg-[#080b14] px-4 py-3 text-white outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-sm text-gray-400 mb-2">
                    Workplace
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#080b14] px-4 py-3 text-white outline-none focus:border-blue-500"
                  >
                    <option value="all">All types</option>
                    <option value="remote">Remote</option>
                    <option value="hybrid">Hybrid</option>
                    <option value="onsite">On-site</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-4">
                <label className="text-sm text-gray-400">Employment type
                  <select value={employment} onChange={e => setEmployment(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#080b14] px-3 py-3 text-white">
                    <option value="">Any</option><option value="full_time">Full-time</option><option value="part_time">Part-time</option><option value="contract">Contract</option><option value="internship">Internship</option>
                  </select>
                </label>
                <label className="text-sm text-gray-400">Experience keywords
                  <input value={experience} onChange={e => setExperience(e.target.value)} placeholder="e.g. entry level" className="mt-2 w-full rounded-lg border border-white/10 bg-[#080b14] px-3 py-3 text-white" />
                </label>
                <label className="text-sm text-gray-400">Minimum salary (listing currency)
                  <input type="number" min="0" value={salaryMin} onChange={e => setSalaryMin(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#080b14] px-3 py-3 text-white" />
                </label>
                <label className="text-sm text-gray-400">Maximum salary (listing currency)
                  <input type="number" min="0" value={salaryMax} onChange={e => setSalaryMax(e.target.value)} className="mt-2 w-full rounded-lg border border-white/10 bg-[#080b14] px-3 py-3 text-white" />
                </label>
              </div>

              <button
                onClick={() => searchJobs()}
                disabled={searching || matching}
                className="mt-5 rounded-lg bg-blue-600 px-7 py-3 font-semibold hover:bg-blue-500 disabled:opacity-50"
              >
                {searching ? "Searching jobs..." : "Search Jobs"}
              </button>
            </section>

            {searched && jobs.length > 0 && (
              <section className="rounded-2xl border border-blue-500/20 bg-blue-500/5 p-5 mb-7">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                  <div>
                    <h2 className="font-semibold text-lg">
                      AI Resume Matching
                    </h2>
                    <p className="text-sm text-gray-400 mt-1">
                      Compare your resume against the discovered jobs and rank them by compatibility.
                    </p>
                  </div>

                  <button
                    onClick={matchJobs}
                    disabled={matching || searching}
                    className="rounded-lg bg-purple-600 px-6 py-3 font-semibold hover:bg-purple-500 disabled:opacity-50"
                  >
                    {matching
                      ? "AI is analyzing jobs..."
                      : matched
                        ? "Match Again"
                        : "\u2726 Match Jobs with AI"}
                  </button>
                </div>
              </section>
            )}

            {matching && (
              <div className="text-center py-12 text-gray-400">
                AI is comparing your resume with job requirements...
              </div>
            )}

            {searched && companyCards.length > 0 && (
              <section className="mb-6 rounded-2xl border border-white/10 bg-[#111827] p-5" aria-label="Companies in job search results">
                <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-semibold">Company explorer</h2>
                    <p className="mt-1 text-xs text-gray-400">Company names and open roles are supplied by the listed job providers; they are not independently verified by ResumeAI.</p>
                  </div>
                  <span className="text-xs text-gray-500">{companyCards.length} companies in current results</span>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {companyCards.slice(0, 12).map(company => (
                    <div key={company.name.toLowerCase()} className="rounded-xl border border-white/10 bg-[#080b14] p-4">
                      <h3 className="font-semibold">{company.name}</h3>
                      <p className="mt-1 text-xs text-gray-400">{company.listings.length} listing{company.listings.length === 1 ? "" : "s"} · {[...new Set(company.listings.map(job => job.source))].join(", ")}</p>
                      <ul className="mt-3 space-y-1 text-sm text-gray-300">
                        {company.listings.slice(0, 3).map(job => <li key={job.id}>{job.title}</li>)}
                      </ul>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {searched && !matching && (
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <h2 className="text-xl font-semibold">
                  {matched ? "AI-ranked job matches" : "Search results"} (
                  {resultTotal})
                </h2>

                {matched && (
                  <span className="text-sm text-green-400">
                    Ranked by resume compatibility
                  </span>
                )}
              </div>
            )}

            <div className="space-y-4">
              {jobs.map((job) => (
                <article
                  key={job.id}
                  className="rounded-xl border border-white/10 bg-[#111827] p-5"
                >
                  <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <h3 className="text-lg font-semibold">
                          {job.title}
                        </h3>

                        {typeof job.matchScore === "number" && (
                          <span
                            className={`rounded-full px-3 py-1 text-sm font-bold ${
                              job.matchScore >= 75
                                ? "bg-green-500/15 text-green-400"
                                : job.matchScore >= 50
                                  ? "bg-yellow-500/15 text-yellow-400"
                                  : "bg-red-500/15 text-red-400"
                            }`}
                          >
                            {job.matchScore}% Match
                          </span>
                        )}
                      </div>

                      <p className="text-blue-400 mt-1">
                        {job.company || "Company not specified"}
                      </p>

                      <div className="flex flex-wrap gap-2 mt-3 text-xs text-gray-300">
                        <span className="rounded-full bg-white/10 px-3 py-1">
                          {job.location || "Location not specified"}
                        </span>

                        {job.jobType && (
                          <span className="rounded-full bg-white/10 px-3 py-1">
                            {job.jobType}
                          </span>
                        )}

                        {job.salary && (
                          <span className="rounded-full bg-white/10 px-3 py-1">
                            {job.salary}
                          </span>
                        )}

                        <span className="rounded-full bg-white/10 px-3 py-1">
                          {job.source}
                        </span>
                      </div>

                      {typeof job.matchScore==="number" && <details className="my-3 rounded-xl border border-slate-700 p-3"><summary className="cursor-pointer">Application readiness review</summary><p>Check each requirement against your actual experience. These signals do not predict hiring decisions.</p><p>{job.matchedSkills?.length||0} matching skills identified · {job.missingSkills?.length||0} skills to verify</p>{job.missingSkills?.map((skill,i)=><p key={i}>Review {skill} — add supporting evidence only if accurate, or plan practice.</p>)}</details>}
                      {job.matchReason && (
                        <div className="mt-4 rounded-lg border border-white/10 bg-[#080b14] p-4">
                          <p className="text-sm font-semibold text-white">
                            AI Match Analysis
                          </p>
                          <p className="text-sm text-gray-300 mt-2 leading-6">
                            {job.matchReason}
                          </p>

                          {job.matchedSkills?.length ? (
                            <div className="mt-3">
                              <p className="text-xs text-green-400 mb-2">
                                Matching skills
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {job.matchedSkills.map((skill, index) => (
                                  <span
                                    key={`${skill}-${index}`}
                                    className="rounded-full bg-green-500/10 px-3 py-1 text-xs text-green-300"
                                  >
                                    {skill}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : null}

                          {job.missingSkills?.length ? (
                            <div className="mt-3">
                              <p className="text-xs text-yellow-400 mb-2">
                                Skills to improve
                              </p>
                              <div className="flex flex-wrap gap-2">
                                {job.missingSkills.map((skill, index) => (
                                  <span
                                    key={`${skill}-${index}`}
                                    className="rounded-full bg-yellow-500/10 px-3 py-1 text-xs text-yellow-300"
                                  >
                                    {skill}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      )}

                      {job.description && (
                        <p className="text-sm text-gray-400 mt-4 leading-6">
                          {job.description.slice(0, 450)}
                          {job.description.length > 450 ? "..." : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex md:flex-col gap-2 shrink-0">
                      <button
                        onClick={() => addToTracker(job)}
                        disabled={isTracked(job.id)}
                        className="rounded-lg border border-blue-500/40 px-4 py-2 text-sm text-blue-400 hover:bg-blue-500/10 disabled:border-green-500/30 disabled:text-green-400 disabled:cursor-not-allowed"
                      >
                        {isTracked(job.id) ? "Saved" : "+ Track Job"}
                      </button>

                      {job.url && (
                        <a
                          href={job.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded-lg bg-blue-600 px-4 py-2 text-center text-sm font-semibold hover:bg-blue-500"
                        >
                          Apply Now
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {searched && (resultPage > 1 || resultHasMore) && (
              <div className="mt-6 flex items-center justify-center gap-4">
                <button disabled={resultPage <= 1 || searching} onClick={() => searchJobs(role, location, type, resultPage - 1)} className="rounded-lg border border-white/10 px-4 py-2 disabled:opacity-40">Previous</button>
                <span className="text-sm text-gray-400">Page {resultPage}</span>
                <button disabled={!resultHasMore || searching} onClick={() => searchJobs(role, location, type, resultPage + 1)} className="rounded-lg border border-white/10 px-4 py-2 disabled:opacity-40">Next</button>
              </div>
            )}

            {!searched && !searching && (
              <div className="text-center py-14 rounded-xl border border-dashed border-white/10">
                <h3 className="text-lg font-semibold">
                  Find your next opportunity
                </h3>
                <p className="text-gray-400 text-sm mt-2">
                  Analyze your resume on the homepage, enter a role and location, and discover jobs matched to your skills.
                </p>
              </div>
            )}
          </>
        )}

        {activeTab === "tracker" && (
          <section>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-2xl font-bold">
                  Application Tracker
                </h2>
                <p className="text-sm text-gray-400 mt-1">
                  Manage your saved jobs and application progress.
                </p>
              </div>

              <button
                disabled={trackerLoading}
                onClick={importLegacyTracker}
                className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold disabled:opacity-50"
              >
                Import browser data
              </button>
              <button
                onClick={enableBrowserReminders}
                className="rounded-lg border border-amber-400/30 px-4 py-2 text-sm font-semibold text-amber-200"
              >
                {remindersEnabled ? "Browser reminders on" : "Enable browser reminders"}
              </button>
              <button
                onClick={() => setActiveTab("search")}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
              >
                + Find Jobs
              </button>
            </div>

            {tracked.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 py-16 text-center">
                <h3 className="text-lg font-semibold">
                  No tracked applications yet
                </h3>
                <p className="text-sm text-gray-400 mt-2">
                  Search for jobs and select Track Job to add them here.
                </p>
                <button
                  onClick={() => setActiveTab("search")}
                  className="mt-5 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold hover:bg-blue-500"
                >
                  Search Jobs
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {tracked.map((job) => (
                  <article
                    key={job.recordId}
                    className="rounded-xl border border-white/10 bg-[#111827] p-5"
                  >
                    <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                      <div className="flex-1">
                        <h3 className="font-semibold text-lg">
                          {job.title}
                        </h3>
                        <p className="text-blue-400 mt-1">
                          {job.company || "Company not specified"}
                        </p>
                        <p className="text-sm text-gray-400 mt-2">
                          {job.location} &#183; {job.source}
                        </p>

                        {typeof job.matchScore === "number" && (
                          <p className="text-sm text-green-400 mt-2">
                            AI Match: {job.matchScore}%
                          </p>
                        )}

                        <p className="text-xs text-gray-500 mt-2">
                          Added: {new Date(job.savedAt).toLocaleDateString()}
                        </p>
                        {job.reminderAt && new Date(job.reminderAt).getTime() > Date.now() && (
                          <p className="mt-2 text-sm text-amber-300">Follow-up reminder: {new Date(job.reminderAt).toLocaleString()}</p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          value={job.status}
                          onChange={(e) =>
                            updateStatus(
                              job.recordId,
                              e.target.value as TrackedJob["status"]
                            )
                          }
                          className="rounded-lg border border-white/10 bg-[#080b14] px-3 py-2 text-sm text-white outline-none focus:border-blue-500"
                        >
                          {STATUSES.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>

                        {job.url && (
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold hover:bg-blue-500"
                          >
                            View Job
                          </a>
                        )}

                        <button
                          onClick={() => removeFromTracker(job.recordId)}
                          className="rounded-lg border border-red-500/30 px-3 py-2 text-sm text-red-400 hover:bg-red-500/10"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                    <details className="mt-4 border-t border-white/10 pt-4">
                      <summary className="cursor-pointer text-sm font-medium text-gray-300">Notes, interview schedule and offer details</summary>
                      <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
                        <label className="text-xs text-gray-400">Interview date
                          <input type="datetime-local" defaultValue={job.interviewAt || ""} onBlur={e => updateApplication(job.recordId, "interviewAt", e.target.value)} className="mt-1 w-full rounded-lg bg-[#080b14] p-3 text-sm text-white" />
                        </label>
                        <label className="text-xs text-gray-400">Follow-up reminder
                          <input type="datetime-local" defaultValue={job.reminderAt || ""} onBlur={e => updateApplication(job.recordId, "reminderAt", e.target.value)} className="mt-1 w-full rounded-lg bg-[#080b14] p-3 text-sm text-white" />
                        </label>
                        <label className="text-xs text-gray-400">Application notes
                          <textarea defaultValue={job.notes || ""} onBlur={e => updateApplication(job.recordId, "notes", e.target.value)} rows={3} className="mt-1 w-full rounded-lg bg-[#080b14] p-3 text-sm text-white" />
                        </label>
                        <label className="text-xs text-gray-400">Offer details for comparison
                          <textarea defaultValue={job.offerDetails || ""} onBlur={e => updateApplication(job.recordId, "offerDetails", e.target.value)} rows={3} placeholder="Compensation, benefits, location, deadline…" className="mt-1 w-full rounded-lg bg-[#080b14] p-3 text-sm text-white" />
                        </label>
                      </div>
                    </details>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <footer className="border-t border-white/10 mt-12 pt-5 text-center text-xs text-gray-500">
          ResumeAI Job Hunter &#183; Applications are saved to your signed-in account.
        </footer>
      </div>
    </main>
  );
}
