import { addDays, formatTime, wibDate } from "@/lib/format";
import { ScheduleItem } from "@/lib/types";

const OPEN = 7;
const CLOSE = 21;
const ROW = 40; // px per hour

/** Minutes since midnight in WIB. */
function wibMinutes(iso: string) {
  const [h, m] = formatTime(iso).split(":").map(Number);
  return h * 60 + m;
}

/**
 * A Monday–Sunday grid from 07:00 to 21:00. Each booking is an absolutely
 * positioned block: top = start time, height = duration.
 */
export default function WeekCalendar({ weekStart, items }: { weekStart: string; items: ScheduleItem[] }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const hours = Array.from({ length: CLOSE - OPEN }, (_, i) => OPEN + i);
  const today = wibDate(new Date());
  const height = (CLOSE - OPEN) * ROW;

  return (
    <div className="table-responsive">
      <div className="week-grid">
        <div />
        {days.map((d) => (
          <div key={d} className={`day-head ${d === today ? "today" : ""}`}>
            {new Date(`${d}T00:00:00+07:00`).toLocaleDateString("en-GB", {
              timeZone: "Asia/Jakarta",
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
          </div>
        ))}

        <div style={{ height }}>
          {hours.map((h) => (
            <div key={h} className="hour-label" style={{ height: ROW }}>
              {String(h).padStart(2, "0")}:00
            </div>
          ))}
        </div>
        {days.map((d) => (
          <div key={d} className="day-col" style={{ height }}>
            {hours.map((h) => (
              <div key={h} className="hour-line" style={{ height: ROW }} />
            ))}
            {items
              .filter((b) => wibDate(b.startAt) === d)
              .map((b) => {
                const top = ((wibMinutes(b.startAt) - OPEN * 60) / 60) * ROW;
                const h = ((wibMinutes(b.endAt) - wibMinutes(b.startAt)) / 60) * ROW;
                return (
                  // a plain block: other people's bookings are private (403)
                  <div
                    key={b.id}
                    className={`cal-event ${b.status}`}
                    style={{ top, height: Math.max(h - 2, 18) }}
                    title={`${b.code} · ${b.purpose} (${b.requester.name})`}
                  >
                    <b>
                      {formatTime(b.startAt)}–{formatTime(b.endAt)}
                    </b>
                    <br />
                    {b.purpose}
                  </div>
                );
              })}
          </div>
        ))}
      </div>
    </div>
  );
}
