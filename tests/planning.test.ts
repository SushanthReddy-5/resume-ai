import { test } from "node:test";
import assert from "node:assert/strict";
import {
  annual,
  eventFile,
  funnel,
} from "../app/job-hunter/components/planning.ts";
test("compensation preserves cents and rejects missing amounts", () => {
  assert.equal(annual("4000.10", "Monthly"), 48001.2);
  for (const v of ["", "-10", "Infinity", "5k"])
    assert.equal(annual(v, "Annual"), null);
});
test("calendar preserves instant and escapes injected fields", () => {
  const v = eventFile(
    "a",
    "Design, HR\nATTENDEE:x",
    "2026-12-24T11:00:00+05:30",
  );
  assert.ok(v.includes("DTSTART:20261224T053000Z"));
  assert.ok(v.includes("DTEND:20261224T060000Z"));
  assert.ok(!v.includes("\nATTENDEE"));
});
test("funnel deduplicates and requires recorded application before later events", () => {
  assert.deepEqual(
    funnel(
      ["Offer", "Applied", "Interview", "Interview"]
        .map((status, i) => ({
          status,
          application_id: "x",
          occurred_at: "2026-12-0" + (i + 1),
        }))
        .reverse(),
    ),
    [1, 1, 0],
  );
});
