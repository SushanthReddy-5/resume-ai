"use client";

import { useState } from "react";

type Message = {
  role: "user" | "assistant";
  content: string;
};

const groups = {
  assistant: {
    title: "AI Career Assistant",
    description: "Your personal AI-powered career companion.",
    tools: [
      ["chat", "Career Assistant"],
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
};

export default function CareerStudio({
  mode,
}: {
  mode: StudioMode;
}) {
  const group = groups[mode];

  const [action, setAction] = useState(group.tools[0][0]);
  const [message, setMessage] = useState("");
  const [resume, setResume] = useState("");
  const [jobDescription, setJobDescription] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!message.trim() || busy) return;

    const request = message.trim();

    setBusy(true);
    setError("");
    setMessage("");

    setMessages(previous => [
      ...previous,
      { role: "user", content: request },
    ]);

    try {
      const response = await fetch("/api/career/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          message: request,
          resumeText: resume,
          jobDescription,
          history: messages.slice(-10),
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "AI request failed.");
      }

      setMessages(previous => [
        ...previous,
        { role: "assistant", content: data.answer },
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Request failed."
      );
      setMessage(request);
    } finally {
      setBusy(false);
    }
  }

  function download(content: string) {
    const blob = new Blob([content], {
      type: "text/plain;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");

    anchor.href = url;
    anchor.download = `ResumeAI-${action}.txt`;
    anchor.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);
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
              setMessages([]);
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

      <details className="rounded-xl border border-white/10 bg-[#111827] p-5">
        <summary className="cursor-pointer font-semibold">
          Personalize with resume and job details
        </summary>

        <div className="mt-4 space-y-3">
          <button
            onClick={() =>
              setResume(localStorage.getItem("resumeai_resume_text") || "")
            }
            className="rounded-lg bg-blue-500/15 text-blue-300 px-4 py-2 text-sm"
          >
            Load Previously Analyzed Resume
          </button>

          <textarea
            value={resume}
            onChange={e => setResume(e.target.value)}
            placeholder="Paste your resume here"
            rows={5}
            className={inputStyle}
          />

          <textarea
            value={jobDescription}
            onChange={e => setJobDescription(e.target.value)}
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
                <div className="flex gap-4 mt-4 text-sm text-blue-400">
                  <button onClick={() => navigator.clipboard.writeText(item.content)}>
                    Copy
                  </button>
                  <button onClick={() => download(item.content)}>
                    Download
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
      </div>

      {error && (
        <p className="rounded-xl bg-red-500/10 p-4 text-red-300">
          {error}
        </p>
      )}

      <textarea
        value={message}
        onChange={e => setMessage(e.target.value)}
        placeholder={examples[action]}
        rows={3}
        className={inputStyle}
        onKeyDown={e => {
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