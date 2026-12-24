"use client";
import { useEffect, useState } from "react";
import {
  recordKinds,
  type CareerRecord,
  type RecordKind,
} from "@/lib/career-records";
const labels: Record<RecordKind, string> = {
  goal: "Career goals",
  milestone: "Learning milestones",
  certification: "Certification plans (verify issuer details)",
  question: "Personal question bank",
  alert: "Saved searches (manage checks in Job Discovery)",
  progress: "Progress journal",
};
const input = "w-full rounded-lg bg-slate-950 border border-slate-600 p-3";
export default function CareerRecords() {
  const [records, setRecords] = useState<CareerRecord[]>([]),
    [kind, setKind] = useState<RecordKind>("goal"),
    [title, setTitle] = useState(""),
    [detail, setDetail] = useState(""),
    [due, setDue] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(true),
    [query, setQuery] = useState("");
  useEffect(() => {
    let active = true;
    fetch("/api/job-hunter/records", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (active) setRecords(d.records);
      })
      .catch((e) => {
        if (active) setError(String(e));
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, []);
  async function save(record: CareerRecord, remove = false) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch(
        "/api/job-hunter/records" + (remove ? "?id=" + record.id : ""),
        {
          method: remove ? "DELETE" : "PUT",
          headers: { "Content-Type": "application/json" },
          body: remove ? undefined : JSON.stringify(record),
        },
      );
      if (!r.ok) throw Error((await r.json()).error);
      setRecords((old) =>
        remove
          ? old.filter((x) => x.id !== record.id)
          : [record, ...old.filter((x) => x.id !== record.id)],
      );
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }
  const [editing, setEditing] = useState<CareerRecord | null>(null);
  function clearEditor() {
    setTitle("");
    setDetail("");
    setDue("");
    setEditing(null);
  }
  const visible = records.filter((x) => x.kind === kind);
  return (
    <section className="rounded-xl border border-slate-700 p-5 space-y-4 my-6">
      <h2 className="text-xl font-bold">Career workspace</h2>
      <label>
        Category
        <select
          className={input}
          value={kind}
          onChange={(e) => {
            clearEditor();
            setKind(e.target.value as RecordKind);
          }}
        >
          {recordKinds.map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
      </label>
      <p>
        {visible.filter((x) => x.done).length} / {visible.length} completed
      </p>
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (
            await save({
              id: editing?.id ?? crypto.randomUUID(),
              kind,
              title,
              detail,
              due,
              done: editing?.done ?? false,
            })
          ) {
            setEditing(null);
            setTitle("");
            setDetail("");
            setDue("");
          }
        }}
      >
        <label>
          Title
          <input
            className={input}
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <label>
          Details / source / answer
          <textarea
            className={input}
            maxLength={8000}
            placeholder={
              kind === "certification"
                ? "Paste the issuer HTTPS link, eligibility and renewal requirements"
                : undefined
            }
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
          />
        </label>
        <label>
          Target date
          <input
            className={input}
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
          />
        </label>
        <button disabled={busy} className="bg-blue-600 rounded-lg p-3">
          {editing ? "Update record" : "Save record"}
        </button>
        {editing && (
          <button type="button" onClick={clearEditor}>
            Cancel edit
          </button>
        )}
      </form>
      <p role="alert">{error}</p>
      <label>
        Filter records
        <input
          className={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {visible
        .filter((x) =>
          (x.title + " " + x.detail)
            .toLowerCase()
            .includes(query.toLowerCase()),
        )
        .map((x) => (
          <article
            key={x.id}
            className="border border-slate-700 rounded-lg p-3"
          >
            <h3 className="font-semibold">{x.title}</h3>
            <p className="whitespace-pre-wrap break-words">{x.detail}</p>
            {x.kind === "certification" &&
              x.detail
                .split(/\s+/)
                .filter((url) => /^https:\/\//i.test(url))
                .map((url, i) => (
                  <a
                    key={i}
                    className="block underline text-blue-300"
                    href={url}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Review user-provided source · {url}
                  </a>
                ))}
            <p>{x.due}</p>
            {x.kind !== "alert" && (
              <button
                className="mr-4 text-blue-300"
                disabled={busy}
                onClick={(e) => {
                  setEditing(x);
                  setTitle(x.title);
                  setDue(x.due);
                  setDetail(x.detail);
                  e.currentTarget
                    .closest("section")
                    ?.querySelector<HTMLInputElement>("form input")
                    ?.focus();
                  e.currentTarget.closest("section")?.scrollIntoView();
                }}
              >
                Edit
              </button>
            )}
            <label>
              <input
                type="checkbox"
                checked={x.done}
                disabled={busy}
                onChange={(e) => void save({ ...x, done: e.target.checked })}
              />{" "}
              Completed
            </label>{" "}
            <button
              disabled={busy}
              onClick={() => {
                if (confirm("Delete this record?")) {
                  if (editing?.id === x.id) clearEditor();
                  void save(x, true);
                }
              }}
              className="text-red-300"
            >
              Delete
            </button>
          </article>
        ))}
    </section>
  );
}
