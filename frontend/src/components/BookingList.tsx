import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import { Search } from "react-bootstrap-icons";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDate, formatTime, STATUS_LABEL } from "@/lib/format";
import { canCancel, canDelete } from "@/lib/permissions";
import { Booking, BookingStatus, Paginated } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { Alert, Empty, Loading, Pagination, StatusPill } from "./ui";

const STATUSES = Object.keys(STATUS_LABEL) as BookingStatus[];

/**
 * Filterable, paginated list of bookings with cancel/delete buttons.
 * scope = mine | supervising | all (all = admins only).
 */
export default function BookingList({ scopes }: { scopes: { value: string; label: string }[] }) {
  const { user } = useAuth();
  const router = useRouter();
  const [scope, setScope] = useState(scopes[0].value);
  const [status, setStatus] = useState("");
  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("startAt:desc");
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  // two-click confirm instead of window.confirm()
  const [confirming, setConfirming] = useState<string | null>(null);

  // ?status=A,B from the dashboard cards
  useEffect(() => {
    if (router.isReady && typeof router.query.status === "string") setStatus(router.query.status);
  }, [router.isReady, router.query.status]);

  const [sortField, order] = sort.split(":");
  const { data, loading, error, reload } = useApi<Paginated<Booking>>("/bookings", {
    scope,
    status: status ? status.split(",") : undefined,
    q,
    sort: sortField,
    order,
    page,
    limit: 10,
  });

  function search(e: FormEvent) {
    e.preventDefault();
    setPage(1);
    setQ(qInput.trim());
  }

  async function act(b: Booking, action: "cancel" | "delete") {
    if (confirming !== `${action}:${b.id}`) return setConfirming(`${action}:${b.id}`);
    setConfirming(null);
    try {
      if (action === "cancel") await api(`/bookings/${b.id}/cancel`, { method: "POST", body: {} });
      else await api(`/bookings/${b.id}`, { method: "DELETE" });
      setMessage({ success: `${b.code} was ${action === "cancel" ? "cancelled" : "deleted"}.` });
      reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  return (
    <section className="panel">
      <form className="row g-2 mb-3 align-items-end" onSubmit={search}>
        {scopes.length > 1 && (
          <div className="col-md-3 col-xl-2">
            <label className="form-label">Show</label>
            <select className="form-select" value={scope} onChange={(e) => (setScope(e.target.value), setPage(1))}>
              {scopes.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="col-md-3">
          <label className="form-label">Status</label>
          <select className="form-select" value={status} onChange={(e) => (setStatus(e.target.value), setPage(1))}>
            <option value="">All statuses</option>
            <option value="PENDING_LECTURER,PENDING_ADMIN">Waiting (any step)</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="col-md-3 col-xl-2">
          <label className="form-label">Sort</label>
          <select className="form-select" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="startAt:desc">Date, newest first</option>
            <option value="startAt:asc">Date, oldest first</option>
            <option value="createdAt:desc">Recently requested</option>
          </select>
        </div>
        <div className="col">
          <label className="form-label">Search</label>
          <div className="input-group">
            <input
              className="form-control"
              placeholder="Code, purpose, room or person"
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
            <button className="btn btn-primary" aria-label="Search">
              <Search />
            </button>
          </div>
        </div>
      </form>

      <Alert error={message.error ?? error} success={message.success} />

      {loading ? (
        <Loading />
      ) : !data?.data.length ? (
        <Empty>
          No bookings found. <Link href="/bookings/new">Make a booking</Link>
        </Empty>
      ) : (
        <>
          <div className="table-responsive">
            <table className="table table-clean">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Room</th>
                  <th>When (WIB)</th>
                  {scope !== "mine" && <th>Requested by</th>}
                  <th>Status</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((b) => (
                  <tr key={b.id}>
                    <td>
                      <Link href={`/bookings/${b.id}`} className="cell-title text-decoration-none">
                        {b.purpose}
                      </Link>
                      <div className="cell-sub">
                        {b.code}
                        {b.seriesId && " · weekly"}
                      </div>
                    </td>
                    <td>
                      <div className="fw-medium">{b.room.code}</div>
                      <div className="cell-sub">{b.attendees} people</div>
                    </td>
                    <td className="text-nowrap">
                      {formatDate(b.startAt)}
                      <div className="cell-sub">
                        {formatTime(b.startAt)}–{formatTime(b.endAt)}
                      </div>
                    </td>
                    {scope !== "mine" && <td>{b.requester.name}</td>}
                    <td>
                      <StatusPill status={b.status} />
                    </td>
                    <td className="text-end text-nowrap">
                      <Link href={`/bookings/${b.id}`} className="btn btn-sm btn-outline-primary me-1">
                        Open
                      </Link>
                      {canCancel(user, b) && (
                        <button className="btn btn-sm btn-outline-danger me-1" onClick={() => act(b, "cancel")}>
                          {confirming === `cancel:${b.id}` ? "Sure?" : "Cancel"}
                        </button>
                      )}
                      {canDelete(user, b) && (
                        <button className="btn btn-sm btn-outline-danger" onClick={() => act(b, "delete")}>
                          {confirming === `delete:${b.id}` ? "Sure?" : "Delete"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} total={data.meta.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}
