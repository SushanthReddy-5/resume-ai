export type HistoryEvent = {application_id:string;status:string;occurred_at:string};
export function monthlyHistory(events:HistoryEvent[]) {
 const months: Record<string,Record<string,number>> = {};
 for (const event of events) {
  const month = event.occurred_at.slice(0,7);
  if (!/^\d{4}-\d{2}$/.test(month)) continue;
  const status = event.status;
  if (!['Saved','Applied','Interview','Rejected','Offer'].includes(status)) continue;
  const row = months[month] ??= {Saved:0,Applied:0,Interview:0,Rejected:0,Offer:0};
  row[status]++;
 }
 return Object.entries(months).sort(([a],[b])=>b.localeCompare(a));
}
