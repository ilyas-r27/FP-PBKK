import Link from "next/link";
import { useState } from "react";
import Layout from "@/components/Layout";
import { Alert, Empty, Loading, Pagination, Panel } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { formatDate, formatTime } from "@/lib/format";
import { Booking, Paginated } from "@/lib/types";
import { useApi } from "@/lib/useApi";

/** The requests that wait for MY decision, most urgent first. */
export default function ApprovalsPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi<Paginated<Booking>>("/bookings/approvals", { page, limit: 10 });
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  async function approve(b: Booking) {
    try {
      await api(`/bookings/${b.id}/approve`, { method: "POST", body: {} });
      setMessage({ success: `${b.code} approved.` });
      reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function reject(b: Booking) {
    if (!reason.trim()) return setMessage({ error: "Please give a reason." });
    try {
      await api(`/bookings/${b.id}/reject`, { method: "POST", body: { reason } });
      setMessage({ success: `${b.code} rejected.` });
      setRejecting(null);
      setReason("");
      reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  return (
    <Layout
      title="Approvals"
      subtitle={
        user?.role === "ADMIN"
          ? "Final step: requests already accepted by a lecturer, and lecturers' own requests."
          : "Step 1: requests from students who chose you as supervisor."
      }
      roles={["LECTURER", "ADMIN"]}
    >
      <Panel>
        <Alert error={message.error ?? error} success={message.success} />
        {loading ? (
          <Loading />
        ) : !data?.data.length ? (
          <Empty>Nothing is waiting for you. 🎉</Empty>
        ) : (
          <>
            <div className="table-responsive">
              <table className="table table-clean">
                <thead>
                  <tr>
                    <th>Request</th>
                    <th>Room</th>
                    <th>When (WIB)</th>
                    <th>Requested by</th>
                    <th className="text-end">Decision</th>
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
                          {b.code} · {b.attendees} people
                          {b.equipment.length > 0 && ` · ${b.equipment.map((e) => `${e.quantity}× ${e.equipment.name}`).join(", ")}`}
                        </div>
                      </td>
                      <td>{b.room.code}</td>
                      <td className="text-nowrap">
                        {formatDate(b.startAt)}
                        <div className="cell-sub">
                          {formatTime(b.startAt)}–{formatTime(b.endAt)}
                        </div>
                      </td>
                      <td>
                        {b.requester.name}
                        <div className="cell-sub">{b.requester.nrpNip}</div>
                      </td>
                      <td className="text-end" style={{ minWidth: 230 }}>
                        {rejecting === b.id ? (
                          <div className="d-flex gap-1">
                            <input
                              className="form-control form-control-sm"
                              placeholder="Reason"
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                              autoFocus
                            />
                            <button className="btn btn-sm btn-danger" onClick={() => reject(b)}>
                              Reject
                            </button>
                            <button className="btn btn-sm btn-outline-primary" onClick={() => setRejecting(null)}>
                              ×
                            </button>
                          </div>
                        ) : (
                          <>
                            <button className="btn btn-sm btn-primary me-1" onClick={() => approve(b)}>
                              Approve
                            </button>
                            <button className="btn btn-sm btn-outline-danger" onClick={() => setRejecting(b.id)}>
                              Reject
                            </button>
                          </>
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
      </Panel>
    </Layout>
  );
}
