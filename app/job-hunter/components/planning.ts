export function annual(amount: string, period: string) {
  if (
    !/^\d{1,12}(\.\d{1,2})?$/.test(amount) ||
    !["Monthly", "Annual"].includes(period)
  )
    return null;
  return (
    (Math.round(Number(amount) * 100) * (period === "Monthly" ? 12 : 1)) / 100
  );
}
export function eventFile(
  id: string,
  title: string,
  date: string,
  now = new Date(),
) {
  const start = new Date(date);
  if (!Number.isFinite(start.getTime())) throw Error("Invalid date");
  const stamp = (d: Date) =>
    d
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d+Z/, "Z");
  const escape = (s: string) =>
    s
      .replace(/\\/g, "\\\\")
      .replace(/[\r\n]+/g, "\\n")
      .replace(/[,;]/g, "\\$&");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ResumeAI//Calendar//EN",
    "BEGIN:VEVENT",
    "UID:" + escape(id) + "@resumeai",
    "DTSTAMP:" + stamp(now),
    "DTSTART:" + stamp(start),
    "DTEND:" + stamp(new Date(+start + 1800000)),
    "SUMMARY:" + escape(title),
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    "DESCRIPTION:ResumeAI reminder",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
export function funnel(
  events: { application_id: string; status: string; occurred_at: string }[],
) {
  const applied = new Set<string>(),
    interviews = new Set<string>(),
    offers = new Set<string>();
  for (const e of [...events].sort(
    (a, b) => Date.parse(a.occurred_at) - Date.parse(b.occurred_at),
  )) {
    const id = e.application_id;
    if (e.status === "Applied") applied.add(id);
    if (!applied.has(id)) continue;
    if (e.status === "Interview") interviews.add(id);
    if (e.status === "Offer") offers.add(id);
  }
  return [applied.size, interviews.size, offers.size];
}
