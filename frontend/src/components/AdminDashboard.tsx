import { BarElement, CategoryScale, Chart as ChartJS, LinearScale, Tooltip } from "chart.js";
import Link from "next/link";
import { useState } from "react";
import { Bar } from "react-chartjs-2";
import { BarChartLine, CalendarCheck, HourglassSplit, PersonCheck } from "react-bootstrap-icons";
import { STATUS_LABEL, wibDate } from "@/lib/format";
import { Booking, BookingStatus, DashboardData, Paginated } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import BookingTable from "./BookingTable";
import { Loading, Panel, StatCard, StatusPill } from "./ui";

// chart.js is tree-shaken: register only what the bar chart uses
ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip);

const STATUS_ORDER: BookingStatus[] = [
  "PENDING_LECTURER",
  "PENDING_ADMIN",
  "APPROVED",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
];

/** Analytics for admins (GET /dashboard) plus the approval queue. */
export default function AdminDashboard() {
  const [period, setPeriod] = useState<"week" | "month">("week");
  const { data, loading } = useApi<DashboardData>("/dashboard", { period });
  const queue = useApi<Paginated<Booking>>("/bookings/approvals", { limit: 5 });

  if (loading && !data) return <Loading />;
  if (!data) return null;

  const today = wibDate(new Date());
  const days = data.perDay;
  const approvedTotal = (data.byStatus.APPROVED ?? 0) + (data.byStatus.COMPLETED ?? 0);
  const rate = data.totals.bookings ? Math.round((approvedTotal / data.totals.bookings) * 100) : 0;

  const chart = {
    labels: days.map((d) =>
      new Date(`${d.date}T00:00:00+07:00`).toLocaleDateString("en-GB", {
        timeZone: "Asia/Jakarta",
        ...(period === "week" ? { weekday: "short" } : { day: "numeric", month: "short" }),
      }),
    ),
    datasets: [
      {
        label: "Bookings",
        data: days.map((d) => d.total),
        // muted bars, today highlighted in navy (like the reference design)
        backgroundColor: days.map((d) => (d.date === today ? "#233d80" : "#b9dcf2")),
        hoverBackgroundColor: "#0078c1",
        borderRadius: 8,
        borderSkipped: false as const,
        maxBarThickness: period === "week" ? 42 : 18,
      },
    ],
  };

  return (
    <>
      <div className="d-flex justify-content-end mb-3">
        <div className="btn-group btn-group-sm">
          {(["week", "month"] as const).map((p) => (
            <button
              key={p}
              className={`btn ${period === p ? "btn-primary" : "btn-outline-primary"}`}
              onClick={() => setPeriod(p)}
            >
              Last {p === "week" ? "7" : "30"} days
            </button>
          ))}
        </div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-sm-6 col-xl-3">
          <StatCard label="Bookings" value={data.totals.bookings} icon={<CalendarCheck />} chip={`last ${data.period.days} days`} />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Approval rate"
            value={`${rate}%`}
            icon={<BarChartLine />}
            chip={`${approvedTotal} approved`}
            chipColor="green"
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Waiting for admin"
            value={data.totals.pendingAdmin}
            icon={<HourglassSplit />}
            chip="needs your decision"
            chipColor={data.totals.pendingAdmin ? "amber" : ""}
            href="/approvals"
          />
        </div>
        <div className="col-sm-6 col-xl-3">
          <StatCard
            label="Waiting for lecturers"
            value={data.totals.pendingLecturer}
            icon={<PersonCheck />}
            chip="step 1 of 2"
          />
        </div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-8">
          <Panel title="Bookings per day" className="h-100">
            <div style={{ height: 260 }}>
              <Bar
                data={chart}
                options={{
                  maintainAspectRatio: false,
                  // only grow the bars upwards; animating x looked broken while the card resizes
                  animations: { x: { duration: 0 }, width: { duration: 0 } },
                  plugins: { legend: { display: false } },
                  scales: {
                    x: { grid: { display: false }, ticks: { color: "#869fb1" } },
                    y: {
                      beginAtZero: true,
                      ticks: { precision: 0, color: "#869fb1" },
                      grid: { color: "#e1e7ec" },
                      border: { display: false },
                    },
                  },
                }}
              />
            </div>
          </Panel>
        </div>
        <div className="col-xl-4">
          <Panel title="By status" className="h-100">
            <ul className="list-unstyled mb-0">
              {STATUS_ORDER.map((s) => (
                <li key={s} className="d-flex justify-content-between align-items-center py-2 border-bottom">
                  <StatusPill status={s} />
                  <span className="fw-semibold" style={{ color: "var(--navy)" }} title={STATUS_LABEL[s]}>
                    {data.byStatus[s] ?? 0}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>

      <div className="row g-4 mb-4">
        <div className="col-xl-6">
          <Panel title="Room utilisation" className="h-100">
            <p className="small text-secondary mt-n2">Approved and completed hours ÷ opening hours in the period.</p>
            {data.utilization.map((u) => (
              <div key={u.roomId} className="mb-3">
                <div className="d-flex justify-content-between small mb-1">
                  <span>
                    <span className="fw-semibold" style={{ color: "var(--navy)" }}>
                      {u.code}
                    </span>{" "}
                    <span className="text-secondary">{u.name}</span>
                  </span>
                  <span>
                    {u.bookedHours} h · <b>{u.percent}%</b>
                  </span>
                </div>
                <div className="progress" style={{ height: 8, background: "var(--blue-50)" }}>
                  <div
                    className="progress-bar"
                    style={{ width: `${Math.min(100, u.percent)}%`, background: "var(--navy)", borderRadius: 8 }}
                  />
                </div>
              </div>
            ))}
          </Panel>
        </div>
        <div className="col-md-6 col-xl-3">
          <Panel title="Top rooms" className="h-100">
            <Ranking items={data.topRooms.map((r) => ({ label: r.code, sub: r.name, value: `${r.count}×` }))} />
          </Panel>
        </div>
        <div className="col-md-6 col-xl-3">
          <Panel title="Top equipment" className="h-100">
            <Ranking items={data.topEquipment.map((e) => ({ label: e.name, value: `${e.quantity} pcs` }))} />
          </Panel>
        </div>
      </div>

      <Panel
        title="Waiting for your approval"
        action={
          <Link href="/approvals" className="btn btn-sm btn-outline-primary">
            Open queue
          </Link>
        }
      >
        {queue.loading ? (
          <Loading />
        ) : (
          <BookingTable bookings={queue.data?.data ?? []} showRequester empty="The queue is empty." />
        )}
      </Panel>
    </>
  );
}

function Ranking({ items }: { items: { label: string; sub?: string; value: string }[] }) {
  if (!items.length) return <div className="empty-state">No data in this period.</div>;
  return (
    <ol className="list-unstyled mb-0">
      {items.map((item, i) => (
        <li key={item.label} className="d-flex align-items-center gap-3 py-2">
          <span
            className="d-inline-grid rounded-circle fw-semibold small"
            style={{
              width: 28,
              height: 28,
              placeItems: "center",
              background: i === 0 ? "var(--navy)" : "var(--blue-50)",
              color: i === 0 ? "#fff" : "var(--navy)",
            }}
          >
            {i + 1}
          </span>
          <span className="me-auto lh-sm">
            <span className="d-block fw-semibold" style={{ color: "var(--navy)" }}>
              {item.label}
            </span>
            {item.sub && <small className="text-secondary">{item.sub}</small>}
          </span>
          <span className="fw-medium">{item.value}</span>
        </li>
      ))}
    </ol>
  );
}
