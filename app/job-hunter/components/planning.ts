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
export function splitProfile(source: string) {
  const result = {
    Name: "",
    Contact: "",
    Summary: "",
    Experience: "",
    Education: "",
    Skills: "",
    Projects: "",
    Certifications: "",
  };
  const parts = source
    .trim()
    .replace(/\r\n/g, "\n")
    .split(
      /\n\n(?=(?:SUMMARY|EXPERIENCE|EDUCATION|SKILLS|PROJECTS|CERTIFICATIONS)\n)/,
    );
  for (const part of parts) {
    const [label, ...rest] = part.split("\n");
    const key = Object.keys(result)
      .slice(2)
      .find((k) => k.toUpperCase() === label) as
      keyof typeof result | undefined;
    if (key && rest.length)
      result[key] = [result[key], rest.join("\n")].filter(Boolean).join("\n\n");
    else {
      result.Name = label;
      result.Contact = rest.join("\n").trim();
    }
  }
  if (Object.values(result).some((x) => x.length > 5000))
    throw Error(
      "This profile is too long for individual fields. Edit the full text in Studio.",
    );
  return result;
}
export function monthDays(month: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return [];
  const [year, m] = month.split("-").map(Number);
  const offset = (new Date(year, m - 1, 1).getDay() + 6) % 7;
  return Array.from(
    { length: offset + new Date(year, m, 0).getDate() },
    (_, i) =>
      i < offset ? "" : month + "-" + String(i - offset + 1).padStart(2, "0"),
  );
}
