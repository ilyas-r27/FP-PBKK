import Link from "next/link";
import { useMemo } from "react";
import { CalendarCheck, CalendarEvent, Clock, HourglassSplit, Plus } from "react-bootstrap-icons";
import { useAuth } from "@/contexts/AuthContext";
import { formatDate, formatTime, STATUS_LABEL, wibDate } from "@/lib/format";
import { Booking, Paginated } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import BookingTable from "./BookingTable";
import QuickSearch from "./QuickSearch";
import { Loading, Panel, StatCard } from "./ui";

/** Dashboard for students and lecturers. */
export default function UserDashboard() {
  const { user } = useAuth();
  // computed once per visit so the queries below stay stable
  const { now, monthStart, monthEnd, weekAgo } = useMemo(() => {
    const today = wibDate(new Date());
    const [y, m] = today.split("-").map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    return {
      now: new Date().toISOString(),
      monthStart: new Date(`${today.slice(0, 7)}-01T00:00:00+07:00`).toISOString(),
      monthEnd: new Date(`${next}-01T00:00:00+07:00`).toISOString(),
      weekAgo: new Date(Date.now() - 7 * 86400_000).toISOString(),
    };
  }, []);

  const active = ["APPROVED", "PENDING_LECTURER", "PENDING_ADMIN"];
  const upcoming = useApi<Paginated<Booking>>("/bookings", {
    status: active,
    from: now,
    sort: "startAt",
    order: "asc",
    limit: 5,
  });
  const pending = useApi<Paginated<Booking>>("/bookings", { status: ["PENDING_LECTURER", "PENDING_ADMIN"], limit: 1 });
  const approvedMonth = useApi<Paginated<Booking>>("/bookings", {
    status: ["APPROVED", "COMPLETED"],
    from: monthStart,
    to: monthEnd,
    limit: 1,
  });
  const upcomingApproved = useApi<Paginated<Booking>>("/bookings", { status: ["APPROVED"], from: now, limit: 1 });
  const newThisWeek = useApi<Paginated<Booking>>("/bookings", { from: weekAgo, limit: 1 });
  const isLecturer = user?.role === "LECTURER";
  const approvals = useApi<Paginated<Booking>>(isLecturer ? "/bookings/approvals" : null, { limit: 5 });

  const next = upcoming.data?.data[0];
  const total = (x: { data: Paginated<Booking> | null }) => x.data?.meta.total ?? "–";

  return (
    <div className="row g-4">
      <div className="col-xl-8">
        <div className="row g-4 mb-4">
          <div className="col-md-4">
            <StatCard
              label="Upcoming (approved)"
              value={total(upcomingApproved)}
              icon={<CalendarCheck />}
              chip={`${total(newThisWeek)} booked recently`}
              href="/bookings"
            />
          </div>
          <div className="col-md-4">
            <StatCard
              label="Waiting for approval"
              value={total(pending)}
              icon={<HourglassSplit />}
              chip="in progress"
              chipColor="amber"
              href="/bookings?status=PENDING_LECTURER,PENDING_ADMIN"
            />
          </div>
          <div className="col-md-4">
            <StatCard
              label="Approved this month"
              value={total(approvedMonth)}
              icon={<Clock />}
              chip={new Date().toLocaleDateString("en-GB", { month: "long", timeZone: "Asia/Jakarta" })}
              chipColor="green"
            />
          </div>
        </div>

        {isLecturer && (
          <Panel
            className="mb-4"
            title="Waiting for your approval"
            action={
              <Link href="/approvals" className="btn btn-sm btn-outline-primary">
                Open queue
              </Link>
            }
          >
            {approvals.loading ? (
              <Loading />
            ) : (
              <BookingTable bookings={approvals.data?.data ?? []} showRequester empty="Nothing is waiting for you." />
            )}
          </Panel>
        )}

        <Panel
          title="Upcoming bookings"
          action={
            <Link href="/bookings" className="btn btn-sm btn-outline-primary">
              See all
            </Link>
          }
        >
          {upcoming.loading ? (
            <Loading />
          ) : (
            <BookingTable bookings={upcoming.data?.data ?? []} empty="You have no upcoming bookings." />
          )}
        </Panel>
      </div>

      <div className="col-xl-4">
        <div className="hero-card mb-4">
          <div className="d-flex justify-content-between align-items-start position-relative" style={{ zIndex: 1 }}>
            <div>
              <div className="muted small fw-medium">Next booking</div>
              {next ? (
                <>
                  <h2 className="display-6 fw-semibold mt-2 mb-0">{next.room.code}</h2>
                  <div className="muted">{next.room.name}</div>
                </>
              ) : (
                <h2 className="h4 mt-2">Nothing planned</h2>
              )}
            </div>
            <CalendarEvent size={28} />
          </div>
          {next ? (
            <div className="position-relative mt-4" style={{ zIndex: 1 }}>
              <div className="fw-semibold">{formatDate(next.startAt)}</div>
              <div className="muted">
                {formatTime(next.startAt)}–{formatTime(next.endAt)} WIB · {STATUS_LABEL[next.status]}
              </div>
              <Link href={`/bookings/${next.id}`} className="btn btn-sm btn-light mt-3 rounded-pill px-3">
                View details
              </Link>
            </div>
          ) : (
            <div className="position-relative mt-4" style={{ zIndex: 1 }}>
              <div className="muted mb-3">Book a room for your class, meeting or event.</div>
              <Link href="/bookings/new" className="btn btn-cta btn-sm">
                <Plus /> New booking
              </Link>
            </div>
          )}
        </div>

        <Panel title="Quick room search">
          <QuickSearch />
        </Panel>
      </div>
    </div>
  );
}
