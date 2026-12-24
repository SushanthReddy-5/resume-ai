type Row = Record<string, unknown>;
function text(value: unknown) {
  return typeof value === "string" ? value : "";
}
function localDate(value: unknown) {
  const date = new Date(text(value));
  return Number.isFinite(date.getTime()) ? date.toISOString() : "";
}
export function listingUrl(value: unknown) {
  try {
    const url = new URL(text(value));
    return ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
export function application(row: Row) {
  const p: Row =
    row.payload && typeof row.payload === "object" ? (row.payload as Row) : {};
  return {
    ...p,
    recordId: row.id,
    id: text(row.job_id) || text(p.id),
    title: text(row.title) || text(p.title),
    company: text(p.company ?? row.company),
    location: text(p.location ?? row.location),
    description: text(p.description ?? row.description),
    url: listingUrl(p.url ?? row.job_url),
    jobType: text(p.jobType ?? row.job_type),
    remote: !!(p.remote ?? row.remote),
    source: text(p.source ?? row.source),
    salary: text(p.salary ?? row.salary),
    status: text(p.status ?? row.status) || "Saved",
    notes: text(p.notes ?? row.notes),
    savedAt: text(p.savedAt ?? row.created_at),
    interviewAt: text(p.interviewAt ?? localDate(row.interview_at)),
    reminderAt: text(p.reminderAt ?? localDate(row.follow_up_at)),
    offerDetails: text(p.offerDetails),
  };
}
export function insertRow(userId: string, payload: Row) {
  return {
    user_id: userId,
    job_id: payload.id,
    title: payload.title,
    company: text(payload.company),
    location: text(payload.location),
    job_url: listingUrl(payload.url),
    status: payload.status,
    notes: text(payload.notes),
    payload,
    updated_at: new Date().toISOString(),
  };
}
export function validPay(input: unknown) {
  if (!input || typeof input !== "object") return false;
  const { amount, period, currency } = input as Row;
  return (
    typeof amount === "string" &&
    /^\d{1,12}(\.\d{1,2})?$/.test(amount) &&
    typeof currency === "string" &&
    /^[A-Z]{3}$/.test(currency) &&
    ["Monthly", "Annual"].includes(text(period))
  );
}
