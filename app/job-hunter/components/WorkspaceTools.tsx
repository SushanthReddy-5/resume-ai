"use client";
import { monthDays, splitProfile } from "./planning";

import { useState, useEffect, useRef } from "react";
import { annual, eventFile } from "./planning";
import JSZip from "jszip";
import {
  resumeSections,
  resumeText,
  escapeMarkup,
  statusSummary,
  parseFeedback,
  type ResumeFields,
} from "@/lib/workspace-tools";
import type { CareerRecord } from "@/lib/career-records";
const input = "w-full rounded-lg border border-slate-600 bg-slate-950 p-3";
const button = "rounded-lg bg-blue-700 px-4 py-2 disabled:opacity-50";
const panel = "my-6 space-y-4 rounded-xl border border-slate-700 p-5";
async function request(url: string, method = "GET", body?: unknown) {
  const r = await fetch(url, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error || "Request failed");
  return d;
}
function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function ResumeBuilder() {
  const [fields, setFields] = useState<ResumeFields>(
      () =>
        Object.fromEntries(resumeSections.map((k) => [k, ""])) as ResumeFields,
    ),
    [title, setTitle] = useState("Professional resume"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  const text = resumeText(fields);
  const [profiles, setProfiles] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    request("/api/job-hunter/context")
      .then((d) => {
        if (active)
          setProfiles(
            (d.profiles || []).map((p: { title: string }) => p.title),
          );
      })
      .catch((e) => {
        if (active) setMessage(String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  async function docx() {
    const zip = new JSZip();
    zip.file(
      "[Content_Types].xml",
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    );
    zip.file(
      "_rels/.rels",
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    );
    const paragraphs = text
      .split("\n")
      .map(
        (line) =>
          `<w:p><w:r>${line && line === line.toUpperCase() ? "<w:rPr><w:b/></w:rPr>" : ""}<w:t xml:space="preserve">${escapeMarkup(line)}</w:t></w:r></w:p>`,
      )
      .join("");
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1000" w:bottom="1000" w:left="1000" w:right="1000"/></w:sectPr></w:body></w:document>`,
    );
    download(
      await zip.generateAsync({
        type: "blob",
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
      "ResumeAI-Resume.docx",
    );
  }
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Structured resume builder</h2>
      <label>
        Open saved profile
        <select
          disabled={busy}
          className={input}
          value=""
          onChange={(e) => {
            const name = e.target.value;
            if (
              !name ||
              (text && !confirm("Replace editor contents with saved profile?"))
            )
              return;
            void run(async () => {
              const d = await request(
                "/api/job-hunter/context?title=" + encodeURIComponent(name),
              );
              if (!d.resumeText) throw Error("Profile is empty");
              setFields(splitProfile(d.resumeText));
              setTitle(name);
              setMessage(
                "Review imported headings before saving. Plain text profiles may need rearranging.",
              );
            });
          }}
        >
          <option value="">Select account profile</option>
          {profiles.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        Profile name
        <input
          className={input}
          maxLength={80}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          {resumeSections.map((k) => (
            <label className="block mb-3" key={k}>
              {k}
              <textarea
                className={input}
                rows={k === "Name" || k === "Contact" ? 1 : 3}
                maxLength={5000}
                value={fields[k]}
                onChange={(e) =>
                  setFields((old) => ({ ...old, [k]: e.target.value }))
                }
              />
            </label>
          ))}
        </div>
        <article className="bg-white text-slate-900 p-6 whitespace-pre-wrap break-words">
          <h3 className="text-2xl font-bold">
            {fields.Name || "Resume preview"}
          </h3>
          {resumeSections
            .filter((k) => k !== "Name" && fields[k])
            .map((k) => (
              <div className="mt-4" key={k}>
                {k !== "Contact" && <h4 className="font-bold border-b">{k}</h4>}
                {fields[k]}
              </div>
            ))}
        </article>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          className={button}
          disabled={busy || !text || !title.trim()}
          onClick={() =>
            void run(async () => {
              if (
                profiles.includes(title.trim()) &&
                !confirm("Update the existing " + title.trim() + " profile?")
              )
                return;
              await request("/api/job-hunter/context", "PUT", {
                title,
                resumeText: text,
              });
              setProfiles((old) => Array.from(new Set([...old, title.trim()])));
              setMessage("Resume text saved to account profile.");
            })
          }
        >
          Save profile
        </button>
        <button
          className={button}
          disabled={busy || !text}
          onClick={() => void run(docx)}
        >
          Export DOCX
        </button>
        <button
          className={button}
          disabled={!text}
          onClick={() =>
            download(
              new Blob([JSON.stringify({ title, fields })], {
                type: "application/json",
              }),
              "ResumeAI-draft.json",
            )
          }
        >
          Save editable draft
        </button>
        <label className="block">
          Reopen draft (.json)
          <input
            className={input}
            type="file"
            accept=".json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              void run(async () => {
                if (file.size > 300000) throw Error("Draft exceeds 300 KB");
                const draft = JSON.parse(await file.text());
                if (
                  typeof draft?.title !== "string" ||
                  draft.title.length > 80 ||
                  !resumeSections.every(
                    (key) =>
                      typeof draft.fields?.[key] === "string" &&
                      draft.fields[key].length <= 5000,
                  )
                )
                  throw Error("Invalid resume draft.");
                if (
                  text &&
                  !confirm(
                    "Replace the current editor contents with this draft?",
                  )
                )
                  return;
                setTitle(draft.title);
                setFields(
                  Object.fromEntries(
                    resumeSections.map((key) => [key, draft.fields[key]]),
                  ) as ResumeFields,
                );
              });
            }}
          />
        </label>
        <button
          className={button}
          disabled={!text}
          onClick={() => {
            const w = window.open("", "_blank");
            if (!w) {
              setMessage("Allow pop-ups to print.");
              return;
            }
            w.document.write(
              `<html><head><title>Resume</title><style>body{font:11pt/1.5 Arial;white-space:pre-wrap;margin:20mm}</style></head><body>${escapeMarkup(text)}</body></html>`,
            );
            w.document.close();
            w.print();
          }}
        >
          Print / Save PDF
        </button>
      </div>
      <p role="status">{message}</p>
    </section>
  );
}
export function InterviewPractice() {
  const [bank, setBank] = useState<CareerRecord[]>([]),
    [bankStatus, setBankStatus] = useState("");
  const [start, setStart] = useState(0),
    [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    let active = true;
    request("/api/job-hunter/records")
      .then((d) => {
        if (active)
          setBank(
            (d.records || []).filter(
              (r: CareerRecord) => r.kind === "question",
            ),
          );
      })
      .catch((e) => {
        if (active) setBankStatus(String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!start) return;
    const id = setInterval(
      () => setElapsed(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => clearInterval(id);
  }, [start]);
  const [scores, setScores] = useState<number[]>([]);
  const [role, setRole] = useState(""),
    [mode, setMode] = useState("technical"),
    [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState(""),
    [feedback, setFeedback] = useState<{
      score: number;
      feedback: string;
    } | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function act(grade: boolean) {
    setBusy(true);
    setError("");
    try {
      const d = await request("/api/career/assistant", "POST", {
        action: grade ? "interview-feedback" : "interview-simulator",
        message: grade
          ? `Evaluate the ${mode} answer for ${role}. Return only JSON with integer score 0-100 and feedback string, considering relevance, accuracy and clarity equally. Question: ${question}\nAnswer: ${answer}`
          : `Ask one ${mode} practice question for ${role}. Return only the question. Previous question: ${question}`,
      });
      if (grade) {
        const f = parseFeedback(d.answer);
        if (!f) throw Error("AI did not return valid scoring JSON. Retry.");
        await request("/api/job-hunter/records", "PUT", {
          id: crypto.randomUUID(),
          kind: "progress",
          title: `Interview: ${role}`.slice(0, 200),
          detail: [mode, question, answer, "Score " + f.score, f.feedback]
            .join("\n")
            .slice(0, 8000),
          done: true,
          due: "",
        });
        setStart(0);
        setFeedback(f);
        setScores((old) => [...old, f.score]);
      } else {
        if (typeof d.answer !== "string" || !d.answer.trim())
          throw Error("No question returned");
        setStart(Date.now());
        setElapsed(0);
        setQuestion(d.answer.slice(0, 2000));
        setAnswer("");
        setFeedback(null);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Interactive scored practice</h2>
      <p>
        AI feedback is for practice. Scored answers are saved in your progress
        journal.
      </p>
      {scores.length > 0 && (
        <p role="status">
          {scores.length} answered · Session average{" "}
          {Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)}/100
        </p>
      )}
      <label>
        Target profession
        <input
          className={input}
          value={role}
          maxLength={150}
          onChange={(e) => {
            setRole(e.target.value);
            setScores([]);
            setQuestion("");
            setStart(0);
            setFeedback(null);
          }}
          disabled={busy}
        />
      </label>
      <label>
        Practice type
        <select
          className={input}
          value={mode}
          onChange={(e) => {
            setMode(e.target.value);
            setScores([]);
            setQuestion("");
            setStart(0);
            setFeedback(null);
          }}
          disabled={busy}
        >
          <option>technical</option>
          <option>behavioral</option>
          <option>assessment</option>
        </select>
      </label>
      <button
        className={button}
        disabled={busy || !role.trim()}
        onClick={() => void act(false)}
      >
        Generate next question
      </button>
      <label>
        Practice a saved question
        <select
          className={input}
          value=""
          disabled={busy || !role.trim()}
          onChange={(e) => {
            const q = bank.find((x) => x.id === e.target.value);
            if (!q) return;
            setQuestion(q.detail.startsWith(q.title) ? q.detail : q.title);
            setAnswer("");
            setFeedback(null);
            setElapsed(0);
            setStart(Date.now());
          }}
        >
          <option value="">Select a question</option>
          {bank.map((q) => (
            <option key={q.id} value={q.id}>
              {q.title}
            </option>
          ))}
        </select>
      </label>
      <p role="status">{bankStatus}</p>
      {question && (
        <>
          <p className="whitespace-pre-wrap">{question}</p>
          <p>Response time · {elapsed}s</p>
          <button
            disabled={
              busy || bank.some((q) => q.title === question.slice(0, 200))
            }
            className={button}
            onClick={async () => {
              setBusy(true);
              try {
                const r: CareerRecord = {
                  id: crypto.randomUUID(),
                  kind: "question",
                  title: question.slice(0, 200),
                  detail: question,
                  done: false,
                  due: "",
                };
                await request("/api/job-hunter/records", "PUT", r);
                setBank((old) => [r, ...old]);
                setBankStatus("Saved to your question bank.");
              } catch (e) {
                setBankStatus(String(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Save question
          </button>
          <label>
            Your answer
            <textarea
              className={input}
              maxLength={1800}
              value={answer}
              onChange={(e) => setAnswer(e.target.value)}
              disabled={busy || !!feedback}
            />
          </label>
          <button
            className={button}
            disabled={busy || !!feedback || !answer.trim()}
            onClick={() => void act(true)}
          >
            Score answer and save
          </button>
        </>
      )}
      {feedback && (
        <p>
          AI practice score: {feedback.score}/100 — {feedback.feedback}
        </p>
      )}
      <p role="alert">{error}</p>
    </section>
  );
}
type Application = {
  recordId: string;
  title: string;
  company: string;
  status: string;
  savedAt: string;
  interviewAt?: string;
  reminderAt?: string;
  pay?: { amount: string; currency: string; period: string };
  offerDetails?: string;
};
export function TrackerInsights({ items }: { items: Application[] }) {
  const counts = statusSummary(items);
  const [month, setMonth] = useState(() =>
    new Date().toISOString().slice(0, 7),
  );
  const [day, setDay] = useState("");
  const dates = items
    .flatMap((x) =>
      [
        ["Interview", x.interviewAt],
        ["Follow-up", x.reminderAt],
      ].map(([kind, date]) => ({ x, kind, date: date || "" })),
    )
    .filter(
      (e) => e.date.startsWith(month) && Number.isFinite(Date.parse(e.date)),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <section className={panel}>
      <h2 className="text-xl font-bold">Application insights</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {Object.entries(counts).map(([k, v]) => (
          <div key={k} className="border rounded p-3">
            {k}: {v}
            <progress
              className="w-full"
              max={Math.max(items.length, 1)}
              value={v}
            />
          </div>
        ))}
      </div>
      <p>Current status distribution, not historical conversion rates.</p>
      <h3 className="font-bold">Interview and follow-up agenda</h3>
      <label>
        Month
        <input
          className={input}
          type="month"
          value={month}
          onChange={(e) => {
            setDay("");
            setMonth(e.target.value);
          }}
        />
      </label>
      <p>
        Local time · Calendar exports include a 15-minute reminder for a
        30-minute event.
      </p>
      <div className="grid grid-cols-7 gap-1 text-center text-xs sm:text-sm">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
          <span key={d}>{d}</span>
        ))}
        {monthDays(month).map((d, i) => {
          const count = dates.filter((e) => e.date.startsWith(d)).length;
          return d ? (
            <button
              key={d}
              className={
                "rounded-lg py-2 " +
                (day === d
                  ? "bg-blue-700"
                  : count
                    ? "bg-teal-900"
                    : "bg-slate-900")
              }
              aria-label={d + " · " + count + " events"}
              aria-pressed={day === d}
              onClick={() => setDay(day === d ? "" : d)}
            >
              {Number(d.slice(-2))}
              {count > 0 && (
                <span className="block text-teal-200">• {count}</span>
              )}
            </button>
          ) : (
            <span key={i} />
          );
        })}
      </div>
      {day && (
        <button className={button} onClick={() => setDay("")}>
          Show whole month
        </button>
      )}
      {day && !dates.some((e) => e.date.startsWith(day)) && (
        <p>No events for this day.</p>
      )}
      {dates
        .filter((e) => !day || e.date.startsWith(day))
        .map(({ x, date, kind }) => (
          <article
            className="flex flex-wrap gap-3 justify-between"
            key={x.recordId + kind}
          >
            <span>
              {new Date(date).toLocaleString()} · {kind} · {x.company} —{" "}
              {x.title}
            </span>
            <button
              className={button}
              onClick={() =>
                download(
                  new Blob(
                    [
                      eventFile(
                        x.recordId + "-" + kind,
                        kind + " " + x.company + " " + x.title,
                        date,
                      ),
                    ],
                    { type: "text/calendar" },
                  ),
                  "resumeai.ics",
                )
              }
            >
              Add to calendar
            </button>
          </article>
        ))}
      {!dates.length && <p>No scheduled events for this month.</p>}
      <h3 className="font-bold">Recorded offers</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr>
              <th>Company</th>
              <th>Role</th>
              <th>Recorded terms</th>
              <th>Compare base pay</th>
            </tr>
          </thead>
          <tbody>
            {items
              .filter((x) => x.status === "Offer")
              .map((x) => (
                <tr key={x.recordId}>
                  <td>{x.company}</td>
                  <td>{x.title}</td>
                  <td className="whitespace-pre-wrap">
                    {x.offerDetails || "Not recorded"}
                  </td>
                  <td>
                    <Pay item={x} label={x.company + " " + x.title} />
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
function Pay({ label, item }: { label: string; item: Application }) {
  const [saving, setSaving] = useState(false),
    [notice, setNotice] = useState("");
  const [amount, setAmount] = useState(item.pay?.amount || ""),
    [currency, setCurrency] = useState(item.pay?.currency || ""),
    [period, setPeriod] = useState(item.pay?.period || "Annual");
  const value = annual(amount, period);
  return (
    <fieldset className="min-w-44 p-2">
      <legend className="sr-only">{label}</legend>
      <label>
        Currency code
        <input
          className={input}
          maxLength={3}
          value={currency}
          onChange={(e) => setCurrency(e.target.value.toUpperCase())}
        />
      </label>
      <label>
        Base pay
        <input
          inputMode="decimal"
          className={input}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
      </label>
      <label>
        Period
        <select
          className={input}
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option>Monthly</option>
          <option>Annual</option>
        </select>
      </label>
      <output>
        {value !== null && /^[A-Z]{3}$/.test(currency)
          ? currency + " " + value.toLocaleString() + " / year"
          : "Enter amount and currency"}
      </output>
      <button
        className={button}
        disabled={saving || value === null || !/^[A-Z]{3}$/.test(currency)}
        onClick={async () => {
          setSaving(true);
          setNotice("");
          try {
            await request("/api/job-hunter/applications", "PATCH", {
              id: item.recordId,
              pay: { amount, currency, period },
            });
            setNotice("Saved to application");
          } catch (e) {
            setNotice(String(e));
          } finally {
            setSaving(false);
          }
        }}
      >
        Save base pay
      </button>
      <p role="status">{notice}</p>
      <p className="text-xs">No currency conversion</p>
    </fieldset>
  );
}
type Listing = {
  id: string;
  url: string;
  title: string;
  company: string;
  source: string;
  salary?: string;
  matchScore?: number;
  matchReason?: string;
};
export function SavedSearchChecks() {
  const [records, setRecords] = useState<CareerRecord[]>([]),
    [role, setRole] = useState(""),
    [location, setLocation] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    request("/api/job-hunter/records")
      .then((d) => {
        if (active)
          setRecords(d.records.filter((r: CareerRecord) => r.kind === "alert"));
      })
      .catch((e) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <details className={panel}>
      <summary className="font-bold cursor-pointer">
        Saved searches and listing salaries ({records.length})
      </summary>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!role.trim()) return;
          const r: CareerRecord = {
            id: crypto.randomUUID(),
            kind: "alert",
            title: role.trim(),
            detail: JSON.stringify({
              role: role.trim(),
              location: location.trim(),
            }),
            done: false,
            due: "",
          };
          try {
            await request("/api/job-hunter/records", "PUT", r);
            setRecords((old) => [r, ...old]);
            setError("");
            setRole("");
            setLocation("");
          } catch (e) {
            setError(String(e));
          }
        }}
      >
        <label>
          Role
          <input
            className={input}
            required
            maxLength={150}
            value={role}
            onChange={(e) => setRole(e.target.value)}
          />
        </label>
        <label>
          Location
          <input
            className={input}
            maxLength={120}
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
        </label>
        <button className={button}>Save search</button>
      </form>
      <p>
        Automatic checks run every 30 minutes while Job Discovery is open and
        visible. Optional AI ranking sends your Primary resume and up to five
        results to the configured model. Provider quotas apply.
      </p>
      {records.map((r) => (
        <Watch key={r.id} record={r} />
      ))}
      <p role="alert">{error}</p>
    </details>
  );
}
function Watch({ record }: { record: CareerRecord }) {
  const [jobs, setJobs] = useState<Listing[]>([]),
    [auto, setAuto] = useState(false),
    [rank, setRank] = useState(false),
    [status, setStatus] = useState(""),
    [nonce, refresh] = useState(0);
  const seen = useRef(new Set<string>());
  const [notifications, setNotifications] = useState(false);
  const notify = useRef(false);
  useEffect(() => {
    if (!auto && !nonce) return;
    let active = true,
      running = false;
    async function check() {
      if (running || !active) return;
      running = true;
      setStatus("Checking listings…");
      try {
        const q = JSON.parse(record.detail);
        if (typeof q?.role !== "string" || typeof q.location !== "string")
          throw Error(
            "Save this search again using the role and location fields.",
          );
        const d = await request(
          "/api/jobs/search?" +
            new URLSearchParams({ role: q.role, location: q.location }),
        );
        if (!active) return;
        const list: Listing[] = d.jobs.filter((j: Listing) =>
          /^https?:\/\//i.test(j.url),
        );
        const fresh = list.filter((j) => !seen.current.has(j.url));
        if (
          fresh.length &&
          seen.current.size &&
          notify.current &&
          "Notification" in window &&
          Notification.permission === "granted"
        ) {
          try {
            new Notification("ResumeAI · " + record.title, {
              body:
                fresh.length + " new listings. Open Job Discovery to review.",
              tag: record.id,
            });
          } catch {
            notify.current = false;
            setNotifications(false);
          }
        }
        list.forEach((j) => seen.current.add(j.url));
        setJobs(list);
        setStatus(
          list.length
            ? fresh.length +
                " new this session · " +
                list.length +
                " current results · " +
                list.filter((j) => j.salary && /\d/.test(j.salary)).length +
                " disclose pay. Check currency and pay period at source."
            : "No listings returned.",
        );
        if (rank && list.length) {
          const profile = await request("/api/job-hunter/context");
          if (!active) return;
          const matches = await request("/api/jobs/match", "POST", {
            resumeText: profile.resumeText,
            jobs: list.slice(0, 5),
          });
          if (active && matches.jobs?.length)
            setJobs([
              ...matches.jobs,
              ...list.filter(
                (j) => !matches.jobs.some((m: Listing) => m.url === j.url),
              ),
            ]);
        }
      } catch (e) {
        if (active) setStatus(String(e));
      } finally {
        running = false;
      }
    }
    void check();
    const timer = auto
      ? setInterval(() => {
          if (!document.hidden) void check();
        }, 1800000)
      : undefined;
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [auto, nonce, rank, record]);
  return (
    <section className="border-t border-slate-700 py-3 space-y-3">
      <h3>{record.title}</h3>
      {auto && (
        <button
          className={button}
          onClick={async () => {
            if (!("Notification" in window)) {
              setStatus("Notifications unavailable on this device.");
              return;
            }
            const allowed =
              !notifications &&
              (await Notification.requestPermission()) === "granted";
            notify.current = allowed;
            setNotifications(allowed);
            if (!allowed && !notifications)
              setStatus(
                "Browser permission unavailable. Checks remain visible here.",
              );
          }}
        >
          {notifications ? "Stop notifications" : "Notify me of new listings"}
        </button>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <button className={button} onClick={() => refresh((n) => n + 1)}>
          Check listings
        </button>
        <label>
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => {
              refresh(0);
              setAuto(e.target.checked);
            }}
          />{" "}
          Automatic checks
        </label>
        <label>
          <input
            type="checkbox"
            checked={rank}
            onChange={(e) => setRank(e.target.checked)}
          />{" "}
          AI ranking
        </label>
      </div>
      <p role="status">{status}</p>
      {jobs.map((j, i) => (
        <article key={j.url + i}>
          <a
            className="underline text-blue-300"
            href={j.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {j.title} · {j.company} · {j.source}
          </a>
          <p>{j.salary || "Pay undisclosed"}</p>
          {j.matchScore !== undefined && (
            <p>
              Match {j.matchScore}% · {j.matchReason}
            </p>
          )}
        </article>
      ))}
    </section>
  );
}
