"use client";
import { funnel } from "./planning";
import { useEffect, useState } from "react";
import { monthlyHistory, type HistoryEvent } from "@/lib/history";
export default function HistoryPanel() {
  const [events, setEvents] = useState<HistoryEvent[]>([]),
    [status, setStatus] = useState("Loading history…");
  useEffect(() => {
    let active = true;
    fetch("/api/job-hunter/history", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (active) {
          setEvents(d.events);
          setStatus(d.events.length ? "" : "No recorded transitions yet.");
        }
      })
      .catch((e) => {
        if (active) setStatus(String(e));
      });
    return () => {
      active = false;
    };
  }, []);
  const [total, interviews, offers] = funnel(events);
  return (
    <section className="my-6 rounded-xl border border-slate-700 p-5">
      <h2 className="text-xl font-bold">Historical application activity</h2>
      <p>
        Monthly status transitions, up to the latest 1,000 events. History
        begins after migration; repeat transitions count separately.
      </p>
      {total > 0 && (
        <p className="my-3 text-blue-200">
          {total} distinct applications marked Applied · {interviews} later
          reached interview ({Math.round((interviews * 100) / total)}%) ·{" "}
          {offers} later reached offer ({Math.round((offers * 100) / total)}%)
          within this history.
        </p>
      )}
      <p role="status">{status}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr>
              {[
                "Month",
                "Saved",
                "Applied",
                "Interview",
                "Rejected",
                "Offer",
              ].map((x) => (
                <th scope="col" key={x}>
                  {x}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthlyHistory(events).map(([month, row]) => (
              <tr key={month}>
                <th scope="row">{month}</th>
                {Object.entries(row).map(([k, v]) => (
                  <td key={k}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
