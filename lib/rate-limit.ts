import { createHash } from "node:crypto";
import { createAdminClient } from "../utils/supabase/admin";

type Entry = { count: number; resetAt: number };
const buckets = new Map<string, Entry>();

function takeLocalRateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count += 1;
  if (buckets.size > 10000) {
    for (const [bucketKey, value] of buckets) if (value.resetAt <= now) buckets.delete(bucketKey);
  }
  return { allowed: entry.count <= limit, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
}

/** Uses the shared Supabase RPC when configured, with process-local fallback for local development. */
export async function takeRateLimit(key: string, limit: number, windowMs: number) {
  try {
    const bucket = createHash("sha256").update(key).digest("hex");
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("consume_resumeai_rate_limit", {
      p_key: bucket,
      p_limit: limit,
      p_window_ms: windowMs,
    });
    if (!error && data) {
      const row = Array.isArray(data) ? data[0] : data;
      if (row && typeof row.allowed === "boolean") {
        return { allowed: row.allowed, retryAfterSeconds: Number(row.retry_after_seconds) || 1, shared: true };
      }
    }
  } catch {
    // Local environments without the service role still receive basic protection.
  }
  if (process.env.VERCEL === "1") {
    return { allowed: false, retryAfterSeconds: 15, shared: false };
  }
  return { ...takeLocalRateLimit(key, limit, windowMs), shared: false };
}
