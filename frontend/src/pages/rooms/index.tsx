import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { Building, People, Search } from "react-bootstrap-icons";
import Layout from "@/components/Layout";
import { Alert, Empty, Loading, Pagination, Panel } from "@/components/ui";
import { roomPhotoUrl } from "@/lib/api";
import { toIso } from "@/lib/format";
import { Paginated, Room } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const EMPTY = { q: "", building: "", minCapacity: "", facilities: [] as string[], date: "", from: "", to: "", sort: "code" };
type Filters = typeof EMPTY;

/**
 * Room search. The filters live in the URL (?q=…&date=…), so a search can be
 * bookmarked and the dashboard's quick search can link straight to it.
 */
export default function RoomsPage() {
  const router = useRouter();
  const [form, setForm] = useState<Filters>(EMPTY);
  const [applied, setApplied] = useState<Filters | null>(null);
  const [page, setPage] = useState(1);
  const [formError, setFormError] = useState<string | null>(null);

  const buildings = useApi<string[]>("/rooms/buildings");
  const facilities = useApi<string[]>("/facilities");

  // read the filters from the URL once it is known (and on every URL change)
  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    const str = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
    const filters = {
      ...EMPTY,
      q: str("q"),
      building: str("building"),
      minCapacity: str("minCapacity"),
      facilities: str("facilities") ? str("facilities").split(",") : [],
      date: str("date"),
      from: str("from"),
      to: str("to"),
      sort: str("sort") || "code",
    };
    setForm(filters);
    setApplied(filters);
    setPage(Number(str("page")) || 1);
  }, [router.isReady, router.query]);

  // all three fields filled in -> only rooms that are free in that window
  const timeWindow = applied && applied.date && applied.from && applied.to ? applied : null;
  const result = useApi<Paginated<Room>>(applied ? "/rooms" : null, {
    q: applied?.q,
    building: applied?.building,
    minCapacity: applied?.minCapacity,
    facilities: applied?.facilities,
    availableFrom: timeWindow ? toIso(timeWindow.date, timeWindow.from) : undefined,
    availableTo: timeWindow ? toIso(timeWindow.date, timeWindow.to) : undefined,
    sort: applied?.sort,
    page,
    limit: 9,
  });

  function pushUrl(filters: Filters, p: number) {
    const query: Record<string, string> = {};
    for (const [k, v] of Object.entries(filters)) {
      const value = Array.isArray(v) ? v.join(",") : v;
      if (value && !(k === "sort" && value === "code")) query[k] = value;
    }
    if (p > 1) query.page = String(p);
    router.push({ pathname: "/rooms", query }, undefined, { shallow: true });
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const someTime = form.date || form.from || form.to;
    if (someTime && !(form.date && form.from && form.to)) {
      return setFormError("Fill in date, from and to to search for free rooms.");
    }
    if (someTime && form.from >= form.to) return setFormError("'To' must be after 'from'.");
    setFormError(null);
    pushUrl(form, 1);
  }

  const toggleFacility = (name: string) =>
    setForm((f) => ({
      ...f,
      facilities: f.facilities.includes(name) ? f.facilities.filter((x) => x !== name) : [...f.facilities, name],
    }));

  // the booking form is pre-filled with the searched time
  const bookHref = (room: Room) =>
    timeWindow
      ? `/bookings/new?roomId=${room.id}&date=${timeWindow.date}&from=${timeWindow.from}&to=${timeWindow.to}`
      : `/bookings/new?roomId=${room.id}`;

  return (
    <Layout title="Find rooms" subtitle="Search by name, size and facilities, or find what is free at a certain time.">
      <div className="row g-4">
        <div className="col-lg-4 col-xl-3">
          <Panel title="Filters">
            <form onSubmit={submit}>
              <div className="mb-3">
                <label className="form-label" htmlFor="q">
                  Search
                </label>
                <input
                  id="q"
                  className="form-control"
                  placeholder="Code or name"
                  value={form.q}
                  onChange={(e) => setForm({ ...form, q: e.target.value })}
                />
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="building">
                  Building
                </label>
                <select
                  id="building"
                  className="form-select"
                  value={form.building}
                  onChange={(e) => setForm({ ...form, building: e.target.value })}
                >
                  <option value="">All buildings</option>
                  {buildings.data?.map((b) => (
                    <option key={b}>{b}</option>
                  ))}
                </select>
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="minCapacity">
                  Seats at least
                </label>
                <input
                  id="minCapacity"
                  type="number"
                  min={1}
                  className="form-control"
                  value={form.minCapacity}
                  onChange={(e) => setForm({ ...form, minCapacity: e.target.value })}
                />
              </div>
              <div className="mb-3">
                <span className="form-label d-block">Facilities</span>
                {facilities.data?.map((name) => (
                  <div className="form-check" key={name}>
                    <input
                      className="form-check-input"
                      type="checkbox"
                      id={`f-${name}`}
                      checked={form.facilities.includes(name)}
                      onChange={() => toggleFacility(name)}
                    />
                    <label className="form-check-label" htmlFor={`f-${name}`}>
                      {name}
                    </label>
                  </div>
                ))}
              </div>
              <hr />
              <span className="form-label d-block">Free between (WIB)</span>
              <input
                type="date"
                className="form-control mb-2"
                aria-label="Date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
              />
              <div className="d-flex gap-2 mb-3">
                <input
                  type="time"
                  className="form-control"
                  aria-label="From"
                  value={form.from}
                  onChange={(e) => setForm({ ...form, from: e.target.value })}
                />
                <input
                  type="time"
                  className="form-control"
                  aria-label="To"
                  value={form.to}
                  onChange={(e) => setForm({ ...form, to: e.target.value })}
                />
              </div>
              <div className="mb-3">
                <label className="form-label" htmlFor="sort">
                  Sort by
                </label>
                <select
                  id="sort"
                  className="form-select"
                  value={form.sort}
                  onChange={(e) => setForm({ ...form, sort: e.target.value })}
                >
                  <option value="code">Code</option>
                  <option value="name">Name</option>
                  <option value="capacity">Capacity</option>
                  <option value="building">Building</option>
                </select>
              </div>
              <Alert error={formError} />
              <div className="d-flex gap-2">
                <button className="btn btn-primary flex-grow-1">
                  <Search className="me-1" /> Search
                </button>
                <button
                  type="button"
                  className="btn btn-outline-primary"
                  onClick={() => {
                    setForm(EMPTY);
                    pushUrl(EMPTY, 1);
                  }}
                >
                  Reset
                </button>
              </div>
            </form>
          </Panel>
        </div>

        <div className="col-lg-8 col-xl-9">
          {timeWindow && (
            <div className="alert py-2" style={{ background: "var(--blue-50)", borderColor: "var(--blue-200)", color: "var(--navy)" }}>
              Showing rooms that are <b>free</b> on {timeWindow.date}, {timeWindow.from}–{timeWindow.to} WIB.
            </div>
          )}
          <Alert error={result.error} />
          {result.loading ? (
            <Loading />
          ) : !result.data?.data.length ? (
            <div className="panel">
              <Empty>No rooms match these filters.</Empty>
            </div>
          ) : (
            <>
              <div className="row g-4">
                {result.data.data.map((room) => (
                  <div className="col-md-6 col-xxl-4" key={room.id}>
                    <div className="card room-card">
                      <Link href={`/rooms/${room.id}`} className="text-decoration-none">
                        <div className="room-photo">
                          {room.photos[0] ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={roomPhotoUrl(room.photos[0].fileName)} alt={room.name} />
                          ) : (
                            <Building size={48} />
                          )}
                        </div>
                      </Link>
                      <div className="p-3 d-flex flex-column flex-grow-1">
                        <div className="d-flex justify-content-between align-items-start">
                          <div>
                            <Link
                              href={`/rooms/${room.id}`}
                              className="h6 mb-0 text-decoration-none d-block"
                              style={{ color: "var(--navy)" }}
                            >
                              {room.code}
                            </Link>
                            <div className="small">{room.name}</div>
                          </div>
                          <span className="chip">
                            <People /> {room.capacity}
                          </span>
                        </div>
                        <div className="cell-sub my-2">
                          {room.building} · floor {room.floor}
                        </div>
                        <div className="mb-3">
                          {room.facilities.map((f) => (
                            <span className="facility-tag" key={f.id}>
                              {f.name}
                            </span>
                          ))}
                        </div>
                        <div className="mt-auto d-flex gap-2">
                          <Link href={`/rooms/${room.id}`} className="btn btn-sm btn-outline-primary flex-grow-1">
                            Schedule
                          </Link>
                          <Link href={bookHref(room)} className="btn btn-sm btn-primary flex-grow-1">
                            Book
                          </Link>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <Pagination
                page={result.data.meta.page}
                totalPages={result.data.meta.totalPages}
                total={result.data.meta.total}
                onPage={(p) => applied && pushUrl(applied, p)}
              />
            </>
          )}
        </div>
      </div>
    </Layout>
  );
}
