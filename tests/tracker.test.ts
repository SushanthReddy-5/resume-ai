import { test } from "node:test";
import assert from "node:assert/strict";
import {
  application,
  insertRow,
  listingUrl,
} from "../app/api/job-hunter/applications/tracker.ts";
test("tracker writes required columns independently of user input", () => {
  const payload = {
    id: "job",
    title: "Editor",
    status: "Applied",
    user_id: "untrusted",
    url: "https://example.org/job",
  };
  const row = insertRow("owner", payload);
  assert.deepEqual(
    [row.user_id, row.job_id, row.title, row.status],
    ["owner", "job", "Editor", "Applied"],
  );
  assert.equal(application({ ...row, id: "record" }).recordId, "record");
});
test("legacy tracker columns survive empty JSON and edited notes stay blank", () => {
  const row = {
    id: "uuid",
    job_id: "source",
    title: "Editor",
    notes: "notes",
    payload: {},
    job_url: "https://example.org",
    status: "Interview",
  };
  assert.equal(application(row).status, "Interview");
  assert.equal(application(row).notes, "notes");
  assert.equal(application({ ...row, payload: { notes: "" } }).notes, "");
});
test("only HTTP listing links without embedded credentials are accepted", () => {
  for (const url of [
    "",
    "javascript:void(0)",
    "data:text/html,test",
    "https://user@example.org",
  ])
    assert.equal(listingUrl(url), "");
});
import { validPay } from "../app/api/job-hunter/applications/tracker.ts";
import {
  splitProfile,
  monthDays,
} from "../app/job-hunter/components/planning.ts";
import { resumeText } from "../lib/workspace-tools.ts";
test("offer terms reject missing units and non-numeric amounts", () => {
  const pay = { period: "Annual", amount: "12345.50", currency: "INR" };
  assert.ok(validPay(pay));
  for (const v of [
    { currency: "" },
    { amount: "-2" },
    { period: "Daily" },
    { amount: "1e9" },
  ])
    assert.ok(!validPay({ ...pay, ...v }));
});
test("reopens named profile with multiline employment history", () => {
  const text =
    "Alex\n\na@example.org\n\nEXPERIENCE\nTeaching\n\nResearch\n\nSKILLS\nWriting";
  const fields = splitProfile(text);
  assert.equal(fields.Experience, "Teaching\n\nResearch");
  assert.equal(resumeText(fields), text);
});
test("Monday-first calendar accounts for leap days", () => {
  assert.equal(monthDays("2024-02").at(-1), "2024-02-29");
  assert.equal(monthDays("2024-01")[0], "2024-01-01");
  assert.deepEqual(monthDays(""), []);
});
