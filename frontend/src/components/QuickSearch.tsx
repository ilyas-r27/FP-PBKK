import { useRouter } from "next/router";
import { FormEvent, useState } from "react";
import { addDays, wibDate } from "@/lib/format";

/** Date + time + seats -> /rooms with the "free between" filter filled in. */
export default function QuickSearch() {
  const router = useRouter();
  const [date, setDate] = useState(addDays(wibDate(new Date()), 2));
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("11:00");
  const [seats, setSeats] = useState("");

  function submit(e: FormEvent) {
    e.preventDefault();
    router.push({ pathname: "/rooms", query: { date, from, to, ...(seats ? { minCapacity: seats } : {}) } });
  }

  return (
    <form onSubmit={submit} className="row g-2 align-items-end">
      <div className="col-12">
        <label className="form-label">Date</label>
        <input type="date" className="form-control" value={date} onChange={(e) => setDate(e.target.value)} />
      </div>
      <div className="col-6">
        <label className="form-label">From</label>
        <input type="time" className="form-control" value={from} onChange={(e) => setFrom(e.target.value)} />
      </div>
      <div className="col-6">
        <label className="form-label">To</label>
        <input type="time" className="form-control" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="col-12">
        <label className="form-label">Seats needed</label>
        <input
          type="number"
          min={1}
          className="form-control"
          placeholder="Any"
          value={seats}
          onChange={(e) => setSeats(e.target.value)}
        />
      </div>
      <div className="col-12">
        <button className="btn btn-cta w-100">Find a free room</button>
      </div>
    </form>
  );
}
