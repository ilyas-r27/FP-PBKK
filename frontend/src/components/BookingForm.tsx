import { useRouter } from "next/router";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { FileEarmarkPdf, Search } from "react-bootstrap-icons";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { addDays, toIso, wibDate, wibTime } from "@/lib/format";
import { Booking, EquipmentAvailability, Paginated, Room } from "@/lib/types";
import { Alert, Panel } from "./ui";

interface Lecturer {
  id: string;
  name: string;
  email: string;
  nrpNip: string;
}

const MAX_LETTER = 2 * 1024 * 1024;

/**
 * Create (no `booking`) or edit (with `booking`) a booking.
 * Sends multipart/form-data because of the optional PDF letter; the equipment
 * list goes as a JSON string (the API parses it).
 */
export default function BookingForm({ booking }: { booking?: Booking }) {
  const { user } = useAuth();
  const router = useRouter();
  const isStudent = user?.role === "STUDENT";
  const editing = !!booking;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomId, setRoomId] = useState(booking?.roomId ?? "");
  const [date, setDate] = useState(booking ? wibDate(booking.startAt) : addDays(wibDate(new Date()), 2));
  const [from, setFrom] = useState(booking ? wibTime(booking.startAt) : "09:00");
  const [to, setTo] = useState(booking ? wibTime(booking.endAt) : "11:00");
  const [purpose, setPurpose] = useState(booking?.purpose ?? "");
  const [attendees, setAttendees] = useState(String(booking?.attendees ?? ""));
  const [repeatWeeks, setRepeatWeeks] = useState("1");
  const [supervisor, setSupervisor] = useState<Lecturer | null>(
    booking?.supervisor ? { ...booking.supervisor, nrpNip: "" } : null,
  );
  const [lecturerQuery, setLecturerQuery] = useState("");
  const [lecturers, setLecturers] = useState<Lecturer[]>([]);
  const [equipment, setEquipment] = useState<Record<string, number>>(
    Object.fromEntries(booking?.equipment.map((e) => [e.equipmentId, e.quantity]) ?? []),
  );
  const [availability, setAvailability] = useState<EquipmentAvailability[]>([]);
  const [letter, setLetter] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // pre-fill from the URL (?roomId=…&date=…&from=…&to=…) when coming from the room search
  useEffect(() => {
    if (!router.isReady || editing) return;
    const q = router.query;
    if (typeof q.roomId === "string") setRoomId(q.roomId);
    if (typeof q.date === "string") setDate(q.date);
    if (typeof q.from === "string") setFrom(q.from);
    if (typeof q.to === "string") setTo(q.to);
  }, [router.isReady, router.query, editing]);

  useEffect(() => {
    api<Paginated<Room>>("/rooms", { query: { limit: 50, sort: "code" } })
      .then((res) => setRooms(res.data))
      .catch((e) => setError(e.message));
  }, []);

  // lecturer picker: search as you type (small delay so we do not call the API on every key)
  useEffect(() => {
    if (!isStudent) return;
    const timer = setTimeout(() => {
      api<Paginated<Lecturer>>("/users/lecturers", { query: { q: lecturerQuery, limit: 6 } })
        .then((res) => setLecturers(res.data))
        .catch(() => setLecturers([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [lecturerQuery, isStudent]);

  const start = useMemo(() => (date && from ? toIso(date, from) : null), [date, from]);
  const end = useMemo(() => (date && to ? toIso(date, to) : null), [date, to]);

  // live equipment availability for the chosen time (own booking excluded when editing)
  useEffect(() => {
    if (!start || !end || end <= start) return setAvailability([]);
    api<EquipmentAvailability[]>("/equipment/availability", {
      query: { start, end, excludeBookingId: booking?.id },
    })
      .then(setAvailability)
      .catch(() => setAvailability([]));
  }, [start, end, booking?.id]);

  const room = rooms.find((r) => r.id === roomId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    // quick checks here; the API checks everything again
    if (!roomId) return setError("Choose a room.");
    if (!start || !end || end <= start) return setError("The end time must be after the start time.");
    if (isStudent && !supervisor) return setError("Choose your supervising lecturer.");
    if (isStudent && !editing && !letter) return setError("Attach the official letter (PDF).");
    if (letter && letter.size > MAX_LETTER) return setError("The letter must be 2 MB or smaller.");
    if (room && Number(attendees) > room.capacity) return setError(`This room has only ${room.capacity} seats.`);

    const form = new FormData();
    form.set("roomId", roomId);
    form.set("startAt", start);
    form.set("endAt", end);
    form.set("purpose", purpose);
    form.set("attendees", attendees);
    if (supervisor) form.set("supervisorId", supervisor.id);
    const items = Object.entries(equipment)
      .filter(([, quantity]) => quantity > 0)
      .map(([equipmentId, quantity]) => ({ equipmentId, quantity }));
    form.set("equipment", JSON.stringify(items));
    if (!editing && Number(repeatWeeks) > 1) form.set("repeatWeeks", repeatWeeks);
    if (letter) form.set("letter", letter);

    setBusy(true);
    try {
      if (editing) {
        await api<Booking>(`/bookings/${booking.id}`, { method: "PATCH", form });
        router.push(`/bookings/${booking.id}?saved=1`);
      } else {
        const created = await api<Booking[]>("/bookings", { method: "POST", form });
        router.push(`/bookings/${created[0].id}?created=${created.length}`);
      }
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="row g-4">
        <div className="col-xl-7">
          <Panel title="When and where" className="mb-4">
            <div className="row g-3">
              <div className="col-12">
                <label className="form-label" htmlFor="room">
                  Room
                </label>
                <select id="room" className="form-select" value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                  <option value="">Choose a room…</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.code} · {r.name} ({r.capacity} seats)
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-6">
                <label className="form-label" htmlFor="date">
                  Date
                </label>
                <input id="date" type="date" className="form-control" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label" htmlFor="from">
                  From (WIB)
                </label>
                <input id="from" type="time" step={900} className="form-control" value={from} onChange={(e) => setFrom(e.target.value)} />
              </div>
              <div className="col-6 col-md-3">
                <label className="form-label" htmlFor="to">
                  To (WIB)
                </label>
                <input id="to" type="time" step={900} className="form-control" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
              {!editing && (
                <div className="col-md-6">
                  <label className="form-label" htmlFor="repeat">
                    Repeat weekly
                  </label>
                  <select id="repeat" className="form-select" value={repeatWeeks} onChange={(e) => setRepeatWeeks(e.target.value)}>
                    <option value="1">Only once</option>
                    {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                      <option key={n} value={n}>
                        {n} weeks in a row
                      </option>
                    ))}
                  </select>
                  <div className="form-text">All weeks are booked together, or none if one is taken.</div>
                </div>
              )}
              <div className="col-12">
                <div className="small text-secondary">
                  Open 07:00–21:00, max 4 hours.{isStudent && " Students must book at least 24 hours ahead."}
                </div>
              </div>
            </div>
          </Panel>

          <Panel title="About the activity">
            <div className="row g-3">
              <div className="col-md-8">
                <label className="form-label" htmlFor="purpose">
                  Purpose
                </label>
                <input
                  id="purpose"
                  className="form-control"
                  maxLength={200}
                  placeholder="e.g. Study group for Algorithms"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                />
              </div>
              <div className="col-md-4">
                <label className="form-label" htmlFor="attendees">
                  Attendees
                </label>
                <input
                  id="attendees"
                  type="number"
                  min={1}
                  className="form-control"
                  value={attendees}
                  onChange={(e) => setAttendees(e.target.value)}
                />
                {room && <div className="form-text">max {room.capacity}</div>}
              </div>

              {isStudent && (
                <div className="col-12">
                  <label className="form-label" htmlFor="lecturer">
                    Supervising lecturer
                  </label>
                  {supervisor ? (
                    <div className="d-flex align-items-center gap-2 p-2 rounded" style={{ background: "var(--blue-50)" }}>
                      <span className="avatar" style={{ width: 32, height: 32, fontSize: "0.75rem" }}>
                        {supervisor.name[0]}
                      </span>
                      <span className="me-auto lh-sm">
                        <b style={{ color: "var(--navy)" }}>{supervisor.name}</b>
                        <br />
                        <small className="text-secondary">{supervisor.email}</small>
                      </span>
                      <button type="button" className="btn btn-sm btn-outline-primary" onClick={() => setSupervisor(null)}>
                        Change
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="input-group">
                        <span className="input-group-text bg-white">
                          <Search />
                        </span>
                        <input
                          id="lecturer"
                          className="form-control"
                          placeholder="Search by name"
                          value={lecturerQuery}
                          onChange={(e) => setLecturerQuery(e.target.value)}
                        />
                      </div>
                      <div className="list-group mt-2">
                        {lecturers.map((l) => (
                          <button
                            type="button"
                            key={l.id}
                            className="list-group-item list-group-item-action"
                            onClick={() => setSupervisor(l)}
                          >
                            <b>{l.name}</b> <small className="text-secondary">· {l.email}</small>
                          </button>
                        ))}
                      </div>
                      <div className="form-text">This lecturer approves the request first, then an admin.</div>
                    </>
                  )}
                </div>
              )}

              <div className="col-12">
                <label className="form-label" htmlFor="letter">
                  Official letter (PDF, max 2 MB){isStudent && !editing ? "" : " – optional"}
                </label>
                <input
                  id="letter"
                  type="file"
                  accept="application/pdf,.pdf"
                  className="form-control"
                  onChange={(e) => setLetter(e.target.files?.[0] ?? null)}
                />
                {editing && booking.letterFileName && !letter && (
                  <div className="form-text">
                    <FileEarmarkPdf /> A letter is attached; choose a file only to replace it.
                  </div>
                )}
              </div>
            </div>
          </Panel>
        </div>

        <div className="col-xl-5">
          <Panel title="Equipment" className="mb-4">
            {!availability.length ? (
              <div className="empty-state">Choose a valid time to see what is available.</div>
            ) : (
              <table className="table table-clean">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="text-center">Free</th>
                    <th style={{ width: 110 }}>Need</th>
                  </tr>
                </thead>
                <tbody>
                  {availability.map((item) => {
                    const wanted = equipment[item.id] ?? 0;
                    const tooMany = wanted > item.available;
                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="cell-title">{item.name}</div>
                          <div className="cell-sub">{item.totalQuantity} in total</div>
                        </td>
                        <td className="text-center">
                          <span className={`chip ${item.available ? "green" : "red"}`}>{item.available}</span>
                        </td>
                        <td>
                          <input
                            type="number"
                            min={0}
                            max={item.available}
                            aria-label={`Quantity of ${item.name}`}
                            className={`form-control form-control-sm ${tooMany ? "is-invalid" : ""}`}
                            value={wanted || ""}
                            placeholder="0"
                            onChange={(e) => setEquipment({ ...equipment, [item.id]: Number(e.target.value) })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
            <div className="form-text">Availability is live for the selected time and counts approved bookings.</div>
          </Panel>

          <Panel>
            <Alert error={error} />
            <p className="small text-secondary">
              {editing
                ? "Saving changes sends the request back to the first approval step."
                : isStudent
                  ? "Your lecturer is asked first, then an admin. You get an e-mail at each step."
                  : user?.role === "ADMIN"
                    ? "As an admin your booking is approved right away."
                    : "An admin reviews your request. You get an e-mail when it is decided."}
            </p>
            <button className="btn btn-cta w-100 py-2" disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : "Send request"}
            </button>
          </Panel>
        </div>
      </div>
    </form>
  );
}
