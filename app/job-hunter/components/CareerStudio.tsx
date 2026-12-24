"use client";

import { useEffect, useState } from "react";
import JSZip from "jszip";

type Message = {
  role: "user" | "assistant";
  content: string;
};

type DiscoveredJob = {
  id: string;
  title: string;
  company: string;
  location: string;
  url: string;
  source: string;
  description: string;
  jobType: string;
  salary: string;
  remote: boolean;
};

const groups = {
  assistant: {
    title: "AI Career Assistant",
    description: "Your personal AI-powered career companion.",
    tools: [
      ["chat", "Career Assistant"],
      ["search", "Find Jobs"],
      ["offer-compare", "Compare Offers"],
    ],
  },
  application: {
    title: "Application Studio",
    description: "Create personalized professional application materials.",
    tools: [
      ["resume", "Resume Tailoring"],
      ["cover-letter", "Cover Letter"],
      ["recruiter-message", "Recruiter Outreach"],
    ],
  },
  interview: {
    title: "Interview Studio",
    description: "Prepare confidently for your next interview.",
    tools: [
      ["interview", "Interview Preparation"],
      ["interview-simulator", "Mock Interview"],
      ["technical-prep", "Role Skills Prep"],
      ["behavioral-prep", "HR & Behavioural"],
      ["assessment", "Practice Quiz"],
      ["interview-feedback", "Answer Feedback"],
    ],
  },
  development: {
    title: "Career Development",
    description: "Build skills and plan your professional growth.",
    tools: [
      ["skill-gap", "Skill Gap Analysis"],
      ["roadmap", "Career Roadmap"],
      ["linkedin", "LinkedIn Optimization"],
      ["salary", "Salary Guidance"],
      ["negotiation", "Salary Negotiation"],
      ["certification", "Certifications"],
      ["goals", "Career Goals"],
      ["progress", "Progress Review"],
      ["networking", "Networking"],
    ],
  },
};

export type StudioMode = keyof typeof groups;

const examples: Record<string, string> = {
  chat: "Help me identify suitable career opportunities.",
  resume: "Tailor my resume for the target job.",
  "cover-letter": "Write a professional cover letter for this role.",
  "recruiter-message": "Write a message to a recruiter.",
  interview: "Prepare interview questions for my target role.",
  "skill-gap": "Identify my missing skills for this profession.",
  roadmap: "Create a six-month career development roadmap.",
  linkedin: "Improve my LinkedIn headline and About section.",
  salary: "Explain salary expectations for my role and location.",
  negotiation: "Help me negotiate a job offer professionally.",
  "interview-simulator":
    "Start an interview for my target role. Ask one question at a time and wait for my answer.",
  "technical-prep":
    "Prepare profession-specific interview questions for my target role.",
  "behavioral-prep":
    "Help me prepare for common HR and behavioral interview questions.",
  assessment:
    "Create a short practice quiz for my target profession and explain answers after I respond.",
  "interview-feedback":
    "Give feedback on this interview answer and suggest a clearer truthful structure.",
  certification:
    "Suggest relevant certifications for my profession and country, and distinguish verified details from estimates.",
  goals: "Help me set measurable career goals for the next six months.",
  progress:
    "Help me review my career development progress and decide a practical next step.",
  networking: "Draft a concise networking message for my career context.",
  "offer-compare":
    "Compare these job offers using only the details I provide and identify missing information.",
};

export default function CareerStudio({ mode }: { mode: StudioMode }) {
  const group = groups[mode];

  const [includeAccount, setIncludeAccount] = useState(false);
  const [action, setAction] = useState(group.tools[0][0]);
  const [message, setMessage] = useState("");
  const [resume, setResume] = useState("");
  const [profileTitle, setProfileTitle] = useState("Primary");
  const [profiles, setProfiles] = useState<string[]>([]);
  const [jobDescription, setJobDescription] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searchResults, setSearchResults] = useState<DiscoveredJob[]>([]);
  const [searchEndpoint, setSearchEndpoint] = useState("");
  const [searchPage, setSearchPage] = useState(1);
  const [searchTotal, setSearchTotal] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/job-hunter/context?mode=${encodeURIComponent(action)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Could not load saved career data.");
        if (!cancelled) {
          setProfileTitle("Primary");
          setProfiles(
            Array.isArray(data.profiles)
              ? data.profiles.map((p: { title: string }) => p.title)
              : [],
          );
          if (typeof data.resumeText === "string") setResume(data.resumeText);
          setMessages(Array.isArray(data.messages) ? data.messages : []);
          setError("");
        }
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            err instanceof Error
              ? err.message
              : "Saved career data is unavailable.",
          );
      });
    return () => {
      cancelled = true;
    };
  }, [action]);

  async function saveResumeProfile(content: string) {
    const response = await fetch("/api/job-hunter/context", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resumeText: content, title: profileTitle }),
    });
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || "Could not save resume profile.");
    setProfiles((old) => Array.from(new Set([...old, profileTitle.trim()])));
  }

  async function importBrowserResume() {
    const content = localStorage.getItem("resumeai_resume_text") || "";
    if (!content.trim()) {
      setError("No browser-saved resume text was found.");
      return;
    }
    if (
      !window.confirm(
        "Save the resume text stored in this browser to your signed-in account?",
      )
    )
      return;
    try {
      await saveResumeProfile(content);
      setResume(content);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import resume.");
    }
  }

  const [notice, setNotice] = useState("");
  const [asset, setAsset] = useState<{
    title: string;
    detail: string;
    kind: string;
  } | null>(null);
  async function submit() {
    if (!message.trim() || busy) return;

    const request = message.trim();
    const intent =
      action === "chat" &&
      /^(?:please )?(?:show|find|search|list|look for)\b.*\b(?:jobs?|openings?|vacancies|internships?|positions?)\b/i.test(
        request,
      )
        ? "search"
        : action;
    setNotice("");

    setBusy(true);
    setError("");
    setMessage("");

    setMessages((previous) => [
      ...previous,
      { role: "user", content: request },
    ]);

    try {
      const response = await fetch("/api/career/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: intent,
          message: request,
          includeAccount,
          resumeText: resume,
          jobDescription,
          history: messages.slice(-10),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "AI request failed.");
      }

      let answer = typeof data.answer === "string" ? data.answer : "";
      if (intent === "search") {
        const requirements = data.requirements;
        if (!requirements?.role)
          throw new Error(
            requirements?.clarification || "Specify a job role to search.",
          );
        const params = new URLSearchParams({
          role: String(requirements.role),
          location: String(requirements.location || ""),
          type: String(requirements.workplace || "all"),
          employment: String(requirements.employmentType || "")
            .toLowerCase()
            .replace(/[ -]/g, "_"),
          experience: String(requirements.experience || ""),
          salaryMin: String(requirements.salaryMin || ""),
          salaryMax: String(requirements.salaryMax || ""),
        });
        setSearchEndpoint(params.toString());
        const jobsResponse = await fetch(`/api/jobs/search?${params}`, {
          cache: "no-store",
        });
        const jobsData = await jobsResponse.json();
        if (!jobsResponse.ok)
          throw new Error(jobsData.error || "Job search failed.");
        const validJobs = Array.isArray(jobsData.jobs)
          ? jobsData.jobs.filter((job: DiscoveredJob) =>
              Boolean(/^https?:\/\//i.test(job.url) && job.title),
            )
          : [];
        setSearchResults(validJobs);
        setSearchPage(1);
        setSearchTotal(Number(jobsData.total) || validJobs.length);
        answer = validJobs.length
          ? `Found ${jobsData.total} provider listings for ${requirements.role}${requirements.location ? ` in ${requirements.location}` : ""}. Results are shown below with their source.`
          : "No provider listings matched those requirements. Try a broader role or location.";
      }

      const completed: Message[] = [
        ...messages,
        { role: "user", content: request },
        { role: "assistant", content: answer },
      ];
      setMessages(completed);
      const saveResponse = await fetch("/api/job-hunter/context", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: action,
          messages: completed
            .slice(-18)
            .map((m) => ({ ...m, content: m.content.slice(0, 4500) })),
        }),
      });
      if (!saveResponse.ok)
        setError(
          "Response received, but conversation history could not be saved.",
        );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Request failed.");
      setMessages(messages);
      setMessage(request);
    } finally {
      setBusy(false);
    }
  }

  function download(content: string, extension = "txt") {
    const blob = new Blob([content], {
      type: "text/plain;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `ResumeAI-${action}.${extension}`;
    anchor.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function escapeXml(value: string) {
    return value.replace(
      /[<>&"']/g,
      (character) =>
        ({
          "<": "&lt;",
          ">": "&gt;",
          "&": "&amp;",
          '"': "&quot;",
          "'": "&apos;",
        })[character] || character,
    );
  }

  async function downloadDocx(content: string) {
    const zip = new JSZip();
    const paragraphs = content
      .replace(/\r/g, "")
      .split("\n")
      .map(
        (line) =>
          `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`,
      )
      .join("");
    zip.file(
      "[Content_Types].xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
    );
    zip.file(
      "_rels/.rels",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    );
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
    );
    const blob = await zip.generateAsync({
      type: "blob",
      mimeType:
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ResumeAI-${action}.docx`;
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function printToPdf(content: string) {
    const popup = window.open("", "_blank", "width=900,height=700");
    if (!popup) {
      setError("Allow pop-ups to print or save this document as PDF.");
      return;
    }
    const safeContent = content.replace(
      /[&<>]/g,
      (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[char] || char,
    );
    popup.document.write(
      `<!doctype html><html><head><title>ResumeAI ${action}</title><style>body{font:11pt/1.55 Arial,sans-serif;color:#172033;max-width:800px;margin:48px auto;white-space:pre-wrap} @page{margin:20mm}</style></head><body>${safeContent}</body></html>`,
    );
    popup.document.close();
    popup.focus();
    popup.print();
  }

  const inputStyle =
    "w-full rounded-xl border border-white/10 bg-[#080b14] p-4 text-white outline-none focus:border-blue-500";

  return (
    <section className="space-y-5">
      <div>
        <p className="text-blue-400 text-sm font-semibold">
          RESUMEAI INTELLIGENCE
        </p>
        <h2 className="text-3xl font-bold mt-2">{group.title}</h2>
        <p className="text-gray-400 mt-2">{group.description}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {group.tools.map(([value, label]) => (
          <button
            key={value}
            disabled={busy}
            onClick={() => {
              setAction(value);
              setAsset(null);
              setNotice("");
              setMessages([]);
              setSearchResults([]);
              setError("");
              setMessage("");
            }}
            className={`rounded-lg px-4 py-3 text-sm font-semibold ${
              action === value
                ? "bg-blue-600 text-white"
                : "bg-white/5 text-gray-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <label className="block text-sm text-slate-300">
        <input
          type="checkbox"
          checked={includeAccount}
          onChange={(e) => setIncludeAccount(e.target.checked)}
        />{" "}
        Include recent career record titles and application summaries with AI
        requests. Offer comparison includes recorded terms. Resume and job text
        are sent separately.
      </label>
      <details className="rounded-xl border border-white/10 bg-[#111827] p-5">
        <summary className="cursor-pointer font-semibold">
          Personalize with resume and job details
        </summary>

        <div className="mt-4 space-y-3">
          <label className="block">
            Resume profile name
            <input
              className={inputStyle}
              maxLength={80}
              value={profileTitle}
              onChange={(e) => setProfileTitle(e.target.value)}
            />
          </label>
          <label className="block">
            Load saved profile
            <select
              className={inputStyle}
              value=""
              onChange={async (e) => {
                const title = e.target.value;
                if (!title) return;
                try {
                  const r = await fetch(
                    `/api/job-hunter/context?title=${encodeURIComponent(title)}`,
                  );
                  const d = await r.json();
                  if (!r.ok) throw Error(d.error);
                  setProfileTitle(title);
                  setResume(d.resumeText);
                } catch (err) {
                  setError(String(err));
                }
              }}
            >
              <option value="">Choose profile</option>
              {profiles.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <button
            onClick={importBrowserResume}
            className="ml-2 rounded-lg border border-white/10 px-4 py-2 text-sm"
          >
            Import browser resume to account
          </button>
          <button
            onClick={() =>
              void saveResumeProfile(resume)
                .then(() => setError(""))
                .catch((err) =>
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Could not save resume.",
                  ),
                )
            }
            className="ml-2 rounded-lg border border-white/10 px-4 py-2 text-sm"
          >
            Save resume profile
          </button>

          <textarea
            value={resume}
            onChange={(e) => setResume(e.target.value)}
            placeholder="Paste your resume here"
            rows={5}
            className={inputStyle}
          />

          <textarea
            value={jobDescription}
            onChange={(e) => setJobDescription(e.target.value)}
            placeholder="Target job description, if applicable"
            rows={5}
            className={inputStyle}
          />

          <p className="text-xs text-gray-400">
            Submitted information is processed by the configured AI provider.
            Remove unnecessary sensitive personal information.
          </p>
        </div>
      </details>

      <div className="rounded-2xl border border-white/10 bg-[#111827] p-5 min-h-[300px]">
        <p role="status">{notice}</p>
        {asset && (
          <form
            className="space-y-3 my-4"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                const r = await fetch("/api/job-hunter/records", {
                  method: "PUT",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    ...asset,
                    id: crypto.randomUUID(),
                    done: false,
                    due: "",
                  }),
                });
                if (!r.ok) throw Error((await r.json()).error);
                setNotice("Saved. Reopen Career Development to review.");
                setAsset(null);
              } catch (e) {
                setError(String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <label>
              Category
              <select
                className={inputStyle}
                value={asset.kind}
                onChange={(e) => setAsset({ ...asset, kind: e.target.value })}
              >
                {[
                  "goal",
                  "milestone",
                  "question",
                  "certification",
                  "progress",
                ].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            <label>
              Record title
              <input
                className={inputStyle}
                required
                maxLength={200}
                value={asset.title}
                onChange={(e) => setAsset({ ...asset, title: e.target.value })}
              />
            </label>
            <label>
              Review AI text before saving
              <textarea
                className={inputStyle}
                rows={5}
                value={asset.detail}
                onChange={(e) => setAsset({ ...asset, detail: e.target.value })}
              />
            </label>
            <p>
              {asset.detail.length} / 8000 characters · Check credential details
              with the issuer.
            </p>
            <button
              disabled={
                busy || asset.detail.length > 8000 || !asset.title.trim()
              }
              className="bg-blue-700 rounded p-2 disabled:opacity-50"
            >
              Confirm save
            </button>{" "}
            <button type="button" onClick={() => setAsset(null)}>
              Cancel
            </button>
          </form>
        )}
        {messages.length === 0 && (
          <div className="py-12 text-center">
            <h3 className="text-xl font-semibold">
              How can ResumeAI help you today?
            </h3>

            <button
              onClick={() => setMessage(examples[action])}
              className="mt-5 rounded-xl border border-blue-500/30 p-4 text-blue-300"
            >
              {examples[action]}
            </button>
          </div>
        )}

        <div className="space-y-5">
          {messages.map((item, index) => (
            <div
              key={index}
              className={`rounded-xl p-5 ${
                item.role === "user"
                  ? "bg-blue-600/15 ml-6"
                  : "bg-[#080b14] border border-white/10"
              }`}
            >
              <p className="text-xs font-semibold text-blue-400 mb-3">
                {item.role === "user" ? "YOU" : "RESUMEAI"}
              </p>

              <div className="whitespace-pre-wrap leading-7 text-gray-200 break-words">
                {item.content}
              </div>

              {item.role === "assistant" && (
                <div className="flex flex-wrap gap-4 mt-4 text-sm text-blue-300">
                  <button
                    onClick={() =>
                      setAsset({
                        kind:
                          action === "goals"
                            ? "goal"
                            : action === "certification"
                              ? "certification"
                              : action === "roadmap" || action === "skill-gap"
                                ? "milestone"
                                : mode === "interview"
                                  ? "question"
                                  : "progress",
                        title: item.content.split("\n")[0].slice(0, 150),
                        detail: item.content,
                      })
                    }
                  >
                    Save to workspace
                  </button>
                  <button
                    onClick={() => navigator.clipboard.writeText(item.content)}
                  >
                    Copy
                  </button>
                  <button onClick={() => download(item.content)}>
                    Download TXT
                  </button>
                  <button onClick={() => printToPdf(item.content)}>
                    Print / Save PDF
                  </button>
                  <button onClick={() => void downloadDocx(item.content)}>
                    Download DOCX
                  </button>
                </div>
              )}
            </div>
          ))}

          {busy && (
            <p className="animate-pulse text-blue-400">
              ResumeAI is preparing your response...
            </p>
          )}
        </div>
        {action === "search" && searchResults.length > 0 && (
          <div className="mt-6 space-y-3">
            {searchResults.map((job) => (
              <article
                key={job.id}
                className="rounded-xl border border-white/10 bg-[#080b14] p-4"
              >
                <h4 className="font-semibold">{job.title}</h4>
                <p className="mt-1 text-sm text-blue-300">
                  {job.company || "Company not specified"}
                </p>
                <p className="mt-1 text-xs text-gray-400">
                  {job.location} · {job.source}
                </p>
                <div className="mt-3 flex gap-3 text-sm">
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-blue-300"
                  >
                    View listing
                  </a>
                  <button
                    onClick={() =>
                      void fetch("/api/job-hunter/applications", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ job, status: "Saved" }),
                      })
                        .then(async (response) => {
                          const data = await response.json();
                          if (!response.ok)
                            throw new Error(
                              data.error || "Could not save job.",
                            );
                          setError("");
                        })
                        .catch((err) =>
                          setError(
                            err instanceof Error
                              ? err.message
                              : "Could not save job.",
                          ),
                        )
                    }
                    className="text-emerald-300"
                  >
                    Save job
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
        {action === "search" && searchResults.length < searchTotal && (
          <button
            onClick={() => {
              const nextPage = searchPage + 1;
              const params = new URLSearchParams(searchEndpoint);
              params.set("page", String(nextPage));
              void fetch(`/api/jobs/search?${params}`, { cache: "no-store" })
                .then(async (response) => {
                  const data = await response.json();
                  if (!response.ok)
                    throw new Error(data.error || "Could not load more jobs.");
                  setSearchResults((current) => [
                    ...current,
                    ...(Array.isArray(data.jobs) ? data.jobs : []),
                  ]);
                  setSearchPage(nextPage);
                })
                .catch((err) =>
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Could not load more jobs.",
                  ),
                );
            }}
            className="mt-4 rounded-lg border border-white/10 px-4 py-2 text-sm"
          >
            Load more listings
          </button>
        )}
      </div>

      {error && (
        <p className="rounded-xl bg-red-500/10 p-4 text-red-300">{error}</p>
      )}

      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        placeholder={examples[action]}
        rows={3}
        className={inputStyle}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
      />

      <div className="flex justify-between gap-3">
        <button
          disabled={busy}
          onClick={() => {
            setMessages([]);
            setError("");
            void fetch("/api/job-hunter/context", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode: action, messages: [] }),
            });
          }}
          className="rounded-lg border border-white/10 px-5 py-3"
        >
          New Conversation
        </button>

        <button
          disabled={busy || !message.trim()}
          onClick={submit}
          className="rounded-lg bg-blue-600 px-7 py-3 font-semibold disabled:opacity-50"
        >
          {busy ? "Processing..." : "Send to ResumeAI"}
        </button>
      </div>
    </section>
  );
}
