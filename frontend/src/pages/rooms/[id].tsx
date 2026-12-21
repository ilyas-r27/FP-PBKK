import Link from "next/link";
import { useRouter } from "next/router";
import { useMemo, useState } from "react";
import { Building, ChevronLeft, ChevronRight, People } from "react-bootstrap-icons";
import Layout from "@/components/Layout";
import WeekCalendar from "@/components/WeekCalendar";
import { Alert, Loading, Panel } from "@/components/ui";
import { roomPhotoUrl } from "@/lib/api";
import { addDays, wibDate } from "@/lib/format";
import { Room, ScheduleItem } from "@/lib/types";
import { useApi } from "@/lib/useApi";

/** Monday of the week that contains `date` ("YYYY-MM-DD"). */
function mondayOf(date: string) {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(date, day === 0 ? -6 : 1 - day);
}

export default function RoomDetailPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : null;
  const [weekStart, setWeekStart] = useState(() => mondayOf(wibDate(new Date())));
  const [photo, setPhoto] = useState(0);

  const room = useApi<Room>(id ? `/rooms/${id}` : null);
  const range = useMemo(
    () => ({
      from: new Date(`${weekStart}T00:00:00+07:00`).toISOString(),
      to: new Date(`${addDays(weekStart, 7)}T00:00:00+07:00`).toISOString(),
    }),
    [weekStart],
  );
  const schedule = useApi<ScheduleItem[]>(id ? `/rooms/${id}/schedule` : null, range);

  if (room.error) {
    return (
      <Layout title="Room">
        <Alert error={room.error} />
      </Layout>
    );
  }
  if (!room.data) {
    return (
      <Layout title="Room">
        <Loading />
      </Layout>
    );
  }
  const r = room.data;

  return (
    <Layout
      title={`${r.code} · ${r.name}`}
      subtitle={`${r.building}, floor ${r.floor}`}
      actions={
        <Link href={`/bookings/new?roomId=${r.id}`} className="btn btn-cta">
          Book this room
        </Link>
      }
    >
      {!r.isActive && <div className="alert alert-warning">This room is under maintenance and cannot be booked.</div>}
      <div className="row g-4 mb-4">
        <div className="col-lg-7">
          <div className="card overflow-hidden h-100">
            <div className="room-photo" style={{ height: 320 }}>
              {r.photos.length ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={roomPhotoUrl(r.photos[photo]?.fileName ?? r.photos[0].fileName)} alt={r.name} />
              ) : (
                <Building size={72} />
              )}
            </div>
            {r.photos.length > 1 && (
              <div className="d-flex gap-2 p-3">
                {r.photos.map((p, i) => (
                  <button
                    key={p.id}
                    className="p-0 border-0 rounded overflow-hidden"
                    style={{ outline: i === photo ? "3px solid var(--blue)" : "none", width: 72, height: 52 }}
                    onClick={() => setPhoto(i)}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={roomPhotoUrl(p.fileName)} alt="" className="w-100 h-100" style={{ objectFit: "cover" }} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        <div className="col-lg-5">
          <Panel title="Details" className="h-100">
            <dl className="row mb-0">
              <dt className="col-5 fw-medium text-secondary">Code</dt>
              <dd className="col-7 fw-semibold" style={{ color: "var(--navy)" }}>
                {r.code}
              </dd>
              <dt className="col-5 fw-medium text-secondary">Capacity</dt>
              <dd className="col-7">
                <People /> {r.capacity} people
              </dd>
              <dt className="col-5 fw-medium text-secondary">Building</dt>
              <dd className="col-7">{r.building}</dd>
              <dt className="col-5 fw-medium text-secondary">Floor</dt>
              <dd className="col-7">{r.floor}</dd>
              <dt className="col-5 fw-medium text-secondary">Facilities</dt>
              <dd className="col-7">
                {r.facilities.length
                  ? r.facilities.map((f) => (
                      <span className="facility-tag" key={f.id}>
                        {f.name}
                      </span>
                    ))
                  : "–"}
              </dd>
            </dl>
            <hr />
            <p className="small text-secondary mb-0">
              Open 07:00–21:00 WIB, up to 4 hours per booking. Students book at least 24 hours ahead, with a
              letter and a supervising lecturer.
            </p>
          </Panel>
        </div>
      </div>

      <Panel
        title="Weekly schedule"
        action={
          <div className="d-flex align-items-center gap-2">
            <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Previous week" onClick={() => setWeekStart(addDays(weekStart, -7))}>
              <ChevronLeft />
            </button>
            <button className="btn btn-sm btn-outline-primary" onClick={() => setWeekStart(mondayOf(wibDate(new Date())))}>
              This week
            </button>
            <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Next week" onClick={() => setWeekStart(addDays(weekStart, 7))}>
              <ChevronRight />
            </button>
          </div>
        }
      >
        <div className="d-flex gap-3 small mb-3">
          <span className="status-pill status-APPROVED">Booked</span>
          <span className="status-pill status-PENDING_ADMIN">Requested (not yet approved)</span>
        </div>
        <Alert error={schedule.error} />
        <WeekCalendar weekStart={weekStart} items={schedule.data ?? []} />
      </Panel>
    </Layout>
  );
}
