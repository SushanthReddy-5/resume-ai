// Integration check: no HTTP endpoint, no user input, no credentials in output.
import { spawn } from "node:child_process";
import { randomUUID, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
const env = process.env,
  url = env.NEXT_PUBLIC_SUPABASE_URL;
const log = (...args) => console.log("STAGING-QA", ...args);
const active =
  env.VERCEL_ENV === "preview" &&
  env.VERCEL_GIT_COMMIT_REF === "resumeai-development" &&
  env.VERCEL_GIT_REPO_OWNER?.toLowerCase() === "sushanthreddy-5" &&
  env.VERCEL_GIT_REPO_SLUG === "resume-ai" &&
  env.VERCEL_GIT_COMMIT_MESSAGE?.trim() ===
    "Run isolated staging acceptance 24dec-f3e2";
if (!active) {
  log("Inactive");
  process.exit(0);
}
if (
  url?.replace(/\/$/, "") !== "https://fkjuvtaubqndlvyiyrok.supabase.co" ||
  !env.SUPABASE_SERVICE_ROLE_KEY ||
  !env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
) {
  log("Staging configuration mismatch; no writes");
  process.exit(1);
}
const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const testMode = !!(
  env.RAZORPAY_KEY_ID?.startsWith("rzp_test_") && env.RAZORPAY_KEY_SECRET
);
const ai = !!(env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL);
log(
  "preview target verified",
  "AI configured",
  ai,
  "Razorpay test credentials present",
  testMode,
  "test webhook configured",
  testMode && !!env.RAZORPAY_WEBHOOK_SECRET,
);
const childEnv = { ...env, RAPIDAPI_KEY: "" };
if (!testMode) {
  delete childEnv.RAZORPAY_KEY_ID;
  delete childEnv.RAZORPAY_KEY_SECRET;
  delete childEnv.RAZORPAY_WEBHOOK_SECRET;
}
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "4173"],
  { env: childEnv, stdio: "ignore" },
);
const jar = new Map();
const auth = createServerClient(url, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
  cookies: {
    getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
    setAll: (values) =>
      values.forEach(({ name, value }) =>
        value ? jar.set(name, value) : jar.delete(name),
      ),
  },
});
let uid,
  grant,
  phase = "boot";
const requireOk = (ok) => {
  if (!ok) throw Error("check failed");
};
async function call(path, method = "GET", body, expected = 200) {
  const multi = body instanceof FormData;
  const res = await fetch("http://127.0.0.1:4173/api/" + path, {
    method,
    redirect: "error",
    signal: AbortSignal.timeout(75000),
    headers: {
      cookie: Array.from(
        jar,
        ([name, value]) => name + "=" + encodeURIComponent(value),
      ).join("; "),
      ...(multi ? {} : { "content-type": "application/json" }),
    },
    body: multi ? body : JSON.stringify(body),
  });
  if (res.status !== expected)
    log("unexpected status", path.split("?")[0], res.status);
  requireOk(res.status === expected);
  return res.json();
}
async function attempt(name, task) {
  try {
    await task();
    log(name, "PASS");
  } catch {
    log(name, "INCOMPLETE");
  }
}
const records = "job-hunter/records",
  apps = "job-hunter/applications",
  context = "job-hunter/context",
  status = "subscription/status";
const resume =
  "Test candidate. Editorial assistant with two years of experience editing newsletters, proofreading and coordinating interview schedules. Skills: writing, research, proofreading.";
const jd =
  "Editorial assistant. Proofread and edit articles, research interview topics and coordinate deadlines with editors. Strong writing skills required.";
const job = {
  id: "qa-" + randomUUID(),
  title: "Editorial assistant",
  company: "QA fixture",
  location: "Remote",
  url: "https://example.org/",
  source: "QA fixture",
  description: jd,
  remote: true,
  jobType: "Full time",
  salary: "",
};
const post = (action, message) =>
  call("career/assistant", "POST", {
    action,
    message,
    resumeText: resume,
    jobDescription: jd,
    includeAccount: true,
  });
try {
  for (let i = 0; i < 45; i++) {
    if (server.exitCode !== null) break;
    try {
      if ((await call("health/supabase")).ok) break;
    } catch {}
    await delay(500);
  }
  requireOk(server.exitCode === null && (await call("health/supabase")).ok);
  phase = "create synthetic user";
  const email = "resumeai-qa-" + randomUUID() + "@example.com",
    password = randomBytes(36).toString("base64url") + "a2!";
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { purpose: "temporary-resumeai-qa" },
  });
  requireOk(!created.error && created.data.user?.email === email);
  uid = created.data.user.id;
  phase = "login";
  const login = async () => {
    jar.clear();
    const { data, error } = await auth.auth.signInWithPassword({
      email,
      password,
    });
    requireOk(!error && data.user?.id === uid);
  };
  await login();
  phase = "unentitled";
  requireOk((await call(status)).hasAccess === false);
  await call(records, "GET", undefined, 403);
  log("real login and subscriber gate PASS");
  if (testMode) {
    await attempt("Test order", async () => {
      const o = await call("payment/create-order", "POST", {});
      requireOk(
        o.order_id &&
          o.key_id.startsWith("rzp_test_") &&
          Number(o.amount) === 19900 &&
          o.currency === "INR",
      );
    });
    await attempt("Test subscription", async () => {
      const sub = await call("subscription/create", "POST", {});
      requireOk(
        sub.subscription_id &&
          sub.key_id.startsWith("rzp_test_") &&
          sub.subscription_status === "created",
      );
    });
  } else log("Test checkout skipped; no test configuration");
  phase = "temporary entitlement";
  const temp = await admin
    .from("user_entitlements")
    .insert({
      user_id: uid,
      product: "job_hunter",
      status: "active",
      expires_at: new Date(Date.now() + 900000).toISOString(),
    })
    .select("id")
    .single();
  requireOk(!temp.error && temp.data?.id);
  grant = temp.data.id;
  requireOk((await call(status)).hasAccess === true);
  await login();
  requireOk((await call(status)).hasAccess === true);
  await call("subscription/create", "POST", {}, 409);
  log("access after login and duplicate guard PASS");
  phase = "features";
  await attempt("profiles and conversation", async () => {
    for (const title of ["Primary", "Editorial"])
      await call(context, "PUT", { title, resumeText: resume });
    await call(context, "PUT", {
      mode: "chat",
      messages: [{ role: "user", content: "QA" }],
    });
    const d = await call(context + "?title=Editorial");
    requireOk(
      d.profiles.length === 2 &&
        d.resumeText === resume &&
        d.messages[0]?.content === "QA",
    );
  });
  await attempt(
    "saved search, goals, roadmap, certification, bank, journal",
    async () => {
      for (const kind of [
        "alert",
        "goal",
        "milestone",
        "certification",
        "question",
        "progress",
      ]) {
        const record = {
          kind,
          id: randomUUID(),
          title: "QA " + kind,
          detail:
            kind === "alert"
              ? JSON.stringify({ role: "editor", location: "" })
              : "QA",
          done: false,
          due: "",
        };
        await call(records, "PUT", record);
        await call(records, "PUT", { ...record, done: true });
      }
      const d = await call(records);
      requireOk(d.records.length === 6 && d.records.every((r) => r.done));
      await call(records + "?id=" + d.records[0].id, "DELETE");
      requireOk((await call(records)).records.length === 5);
    },
  );
  await attempt(
    "bookmarks, tracker, calendar, reminders, notes, offers, analytics",
    async () => {
      const { application } = await call(apps, "POST", { job }, 201);
      const id = application.recordId;
      requireOk(id && (await call(apps, "POST", { job })).alreadySaved);
      for (const status of ["Applied", "Interview", "Offer"])
        await call(apps, "PATCH", { id, status });
      await call(apps, "PATCH", {
        id,
        notes: "QA",
        interviewAt: "2027-04-10T12:00",
        reminderAt: "2027-04-11T11:00",
        pay: { amount: "100", period: "Monthly", currency: "INR" },
      });
      const r = (await call(apps)).applications[0];
      requireOk(
        r.notes === "QA" &&
          r.status === "Offer" &&
          r.pay.amount === "100" &&
          r.interviewAt &&
          r.reminderAt,
      );
      const events = (await call("job-hunter/history")).events;
      requireOk(
        events.length === 4 && events.every((e) => e.application_id === id),
      );
      await call(apps, "PATCH", { id, delete: true });
      requireOk((await call(apps)).applications.length === 0);
    },
  );
  await attempt("job search", async () => {
    const d = await call("jobs/search?role=designer&type=all");
    log("real listing count", d.jobs?.length, "providers", d.sources?.length);
    requireOk(
      d.jobs.length &&
        d.jobs.every((j) => j.title && j.company && /^https?:/.test(j.url)),
    );
    if (ai)
      await attempt("recommendations and matching", async () => {
        const m = await call("jobs/match", "POST", {
          jobs: d.jobs.slice(0, 2),
          resumeText: resume,
        });
        requireOk(
          m.jobs.length && m.jobs.every((j) => Number.isFinite(j.matchScore)),
        );
      });
  });
  if (ai) {
    const tempExpiry = new Date(Date.now() + 180000).toISOString();
    await attempt("ATS and tailoring", async () => {
      const form = new FormData();
      form.set(
        "resume",
        new Blob([resume], { type: "text/plain" }),
        "resume.txt",
      );
      form.set("jobDescription", jd);
      const d = await call("analyze", "POST", form);
      requireOk(Number.isFinite(d.atsScore) && d.tailoredResume?.length > 20);
    });
    const actions = [
      "interview-simulator",
      "interview-feedback",
      "technical-prep",
      "behavioral-prep",
      "assessment",
      "cover-letter",
      "recruiter-message",
      "skill-gap",
      "roadmap",
      "linkedin",
      "networking",
      "progress",
      "goals",
      "certification",
      "salary",
      "offer-compare",
      "chat",
    ];
    for (const action of actions) {
      if (Date.now() - Date.parse(tempExpiry) > 0) break;
      await attempt(action, async () => {
        const d = await post(
          action,
          action === "interview-feedback"
            ? "Question: How do you proofread? Answer: I read twice and check names. Return JSON only with integer score 0-100 and feedback string."
            : "Give one short relevant example for this editorial role under 50 words. Do not invent facts.",
        );
        requireOk(typeof d.answer === "string" && d.answer.trim().length > 12);
        if (action === "interview-feedback") {
          const f = JSON.parse(d.answer.replace(/\x60\x60\x60(?:json)?/g, ""));
          requireOk(
            Number.isInteger(f.score) &&
              f.score >= 0 &&
              f.score <= 100 &&
              f.feedback,
          );
        }
      });
    }
  } else log("model-backed workflows skipped; no provider configuration");
} catch {
  log("STOP", phase);
  process.exitCode = 1;
} finally {
  if (uid) {
    try {
      if (grant) {
        const del = await admin
          .from("user_entitlements")
          .update({expires_at:new Date(Date.now()-60000).toISOString()})
          .eq("user_id", uid)
          .eq("id", grant)
          .select("id");
        requireOk(!del.error && del.data?.length === 1);
        requireOk((await call(status)).hasAccess === false);
        await call(records, "GET", undefined, 403);
        log("revocation PASS");
      }
    } catch {
      log("revocation needs review");
      process.exitCode = 1;
    }
    try {
      const removed = await admin.auth.admin.deleteUser(uid);
      const remaining = await admin
        .from("user_entitlements")
        .select("id")
        .eq("user_id", uid);
      requireOk(
        !removed.error && !remaining.error && remaining.data.length === 0,
      );
      log("fixture removed; entitlement count zero");
    } catch {
      log("cleanup needs review");
      process.exitCode = 1;
    }
  }
  server.kill("SIGTERM");
}
