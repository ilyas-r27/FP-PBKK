import Link from "next/link";
import { useRouter } from "next/router";
import { useState } from "react";
import { FileEarmarkPdf, PencilSquare } from "react-bootstrap-icons";
import Layout from "@/components/Layout";
import { Alert, Loading, Panel, StatusPill } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { api, apiRaw } from "@/lib/api";
import { formatDate, formatDateTime, formatTime, ROLE_LABEL, STATUS_LABEL } from "@/lib/format";
import { canCancel, canDecide, canDelete, canEdit } from "@/lib/permissions";
import { Booking } from "@/lib/types";
import { useApi } from "@/lib/useApi";

type Action = "approve" | "reject" | "cancel";

export default function BookingDetailPage() {
  const { user } = useAuth();
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : null;
  const { data: b, error, setData } = useApi<Booking>(id ? `/bookings/${id}` : null);
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const created = Number(router.query.created);

  /** The letter is private: fetch it with the token, then open it as a blob URL. */
  async function openLetter() {
    try {
      const res = await apiRaw(`/bookings/${b!.id}/letter`);
      const url = URL.createObjectURL(await res.blob());
      window.open(url, "_blank", "noopener");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function submitAction() {
    if (!b || !action) return;
    if (action === "reject" && !note.trim()) return setMessage({ error: "Please give a reason." });
    setBusy(true);
    try {
      const body = action === "approve" ? { note } : { reason: note };
      await api<Booking>(`/bookings/${b.id}/${action}`, { method: "POST", body });
      // reload with the history
      setData(await api<Booking>(`/bookings/${b.id}`));
      setMessage({ success: `Booking ${action === "approve" ? "approved" : action === "reject" ? "rejected" : "cancelled"}.` });
      setAction(null);
      setNote("");
    } catch (err) {
      setMessage({ error: (err as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!confirmDelete) return setConfirmDelete(true);
    try {
      await api(`/bookings/${b!.id}`, { method: "DELETE" });
      router.replace("/bookings");
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  if (error)
    return (
      <Layout title="Booking">
        <Alert error={error} />
      </Layout>
    );
  if (!b)
    return (
      <Layout title="Booking">
        <Loading />
      </Layout>
    );

  const labels: Record<Action, string> = { approve: "Approve", reject: "Reject", cancel: "Cancel booking" };

  return (
    <Layout title={b.purpose} subtitle={`${b.code} · requested ${formatDateTime(b.createdAt)}`} actions={<StatusPill status={b.status} />}>
      {created > 0 && (
        <Alert success={created > 1 ? `${created} weekly bookings were requested.` : "Your request was sent."} />
      )}
      {router.query.saved && <Alert success="Changes saved. The request goes through approval again." />}
      <Alert error={message.error} success={message.success} />

      <div className="row g-4">
        <div className="col-xl-8">
          <div className="hero-card mb-4">
            <div className="row position-relative" style={{ zIndex: 1 }}>
              <div className="col-md-6">
                <div className="muted small">Room</div>
                <div className="h3 mb-0">{b.room.code}</div>
                <div className="muted">
                  {b.room.name} · {b.room.building}
                </div>
              </div>
              <div className="col-md-6 mt-3 mt-md-0">
                <div className="muted small">When</div>
                <div className="h5 mb-0">{formatDate(b.startAt)}</div>
                <div className="muted">
                  {formatTime(b.startAt)}–{formatTime(b.endAt)} WIB
                </div>
              </div>
            </div>
          </div>

          <Panel title="Details" className="mb-4">
            <dl className="row mb-0">
              <dt className="col-sm-4 text-secondary fw-medium">Requested by</dt>
              <dd className="col-sm-8">
                {b.requester.name} <span className="text-secondary">({ROLE_LABEL[b.requester.role]}, {b.requester.nrpNip})</span>
              </dd>
              <dt className="col-sm-4 text-secondary fw-medium">Supervising lecturer</dt>
              <dd className="col-sm-8">{b.supervisor?.name ?? "–"}</dd>
              <dt className="col-sm-4 text-secondary fw-medium">Attendees</dt>
              <dd className="col-sm-8">
                {b.attendees} of {b.room.capacity} seats
              </dd>
              <dt className="col-sm-4 text-secondary fw-medium">Equipment</dt>
              <dd className="col-sm-8">
                {b.equipment.length ? b.equipment.map((e) => `${e.quantity}× ${e.equipment.name}`).join(", ") : "–"}
              </dd>
              {b.seriesId && (
                <>
                  <dt className="col-sm-4 text-secondary fw-medium">Series</dt>
                  <dd className="col-sm-8">Part of a weekly booking</dd>
                </>
              )}
              <dt className="col-sm-4 text-secondary fw-medium">Letter</dt>
              <dd className="col-sm-8">
                {b.letterFileName ? (
                  <button className="btn btn-sm btn-outline-primary" onClick={openLetter}>
                    <FileEarmarkPdf className="me-1" /> Open PDF
                  </button>
                ) : (
                  "–"
                )}
              </dd>
              {b.rejectionReason && (
                <>
                  <dt className="col-sm-4 text-secondary fw-medium">Reason</dt>
                  <dd className="col-sm-8 text-danger">{b.rejectionReason}</dd>
                </>
              )}
            </dl>
          </Panel>

          <Panel title="History">
            <ul className="timeline">
              {b.history?.map((h) => (
                <li key={h.id}>
                  <span className="dot" />
                  <div className="d-flex flex-wrap gap-2 align-items-center">
                    <StatusPill status={h.toStatus} />
                    <small className="text-secondary">{formatDateTime(h.createdAt)}</small>
                  </div>
                  <div className="small mt-1">
                    {h.actor ? (
                      <>
                        by <b>{h.actor.name}</b> ({ROLE_LABEL[h.actor.role]})
                      </>
                    ) : (
                      "by the system"
                    )}
                    {h.fromStatus && <span className="text-secondary"> · from {STATUS_LABEL[h.fromStatus]}</span>}
                  </div>
                  {h.note && <div className="small fst-italic mt-1">“{h.note}”</div>}
                </li>
              ))}
            </ul>
          </Panel>
        </div>

        <div className="col-xl-4">
          <Panel title="Actions">
            <div className="d-grid gap-2">
              {canDecide(user, b) && (
                <>
                  <button className="btn btn-cta" onClick={() => setAction("approve")}>
                    {b.status === "PENDING_LECTURER" ? "Approve (step 1 of 2)" : "Approve"}
                  </button>
                  <button className="btn btn-outline-danger" onClick={() => setAction("reject")}>
                    Reject
                  </button>
                </>
              )}
              {canEdit(user, b) && (
                <Link href={`/bookings/${b.id}/edit`} className="btn btn-outline-primary">
                  <PencilSquare className="me-1" /> Edit
                </Link>
              )}
              {canCancel(user, b) && (
                <button className="btn btn-outline-danger" onClick={() => setAction("cancel")}>
                  Cancel booking
                </button>
              )}
              {canDelete(user, b) && (
                <button className="btn btn-outline-danger" onClick={remove}>
                  {confirmDelete ? "Click again to delete for good" : "Delete"}
                </button>
              )}
              {!canDecide(user, b) && !canEdit(user, b) && !canCancel(user, b) && !canDelete(user, b) && (
                <div className="text-secondary small">There is nothing you can change on this booking.</div>
              )}
            </div>

            {action && (
              <div className="mt-4 p-3 rounded" style={{ background: "var(--surface)" }}>
                <label className="form-label" htmlFor="note">
                  {action === "approve" ? "Note (optional)" : action === "reject" ? "Reason (required)" : "Reason (optional)"}
                </label>
                <textarea id="note" className="form-control mb-2" rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
                <div className="d-flex gap-2">
                  <button
                    className={`btn ${action === "approve" ? "btn-primary" : "btn-danger"} flex-grow-1`}
                    disabled={busy}
                    onClick={submitAction}
                  >
                    {busy ? "Saving…" : labels[action]}
                  </button>
                  <button className="btn btn-outline-primary" onClick={() => setAction(null)}>
                    Back
                  </button>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>
    </Layout>
  );
}
