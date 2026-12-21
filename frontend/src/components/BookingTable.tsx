import { useRouter } from "next/router";
import { formatDate, formatTime } from "@/lib/format";
import { Booking } from "@/lib/types";
import { Empty, StatusPill } from "./ui";

/** A light table of bookings; a row click opens the booking. */
export default function BookingTable({
  bookings,
  showRequester = false,
  empty = "No bookings yet.",
}: {
  bookings: Booking[];
  showRequester?: boolean;
  empty?: string;
}) {
  const router = useRouter();
  if (!bookings.length) return <Empty>{empty}</Empty>;
  return (
    <div className="table-responsive">
      <table className="table table-clean">
        <thead>
          <tr>
            <th>Booking</th>
            <th>Room</th>
            <th>Date</th>
            <th>Time</th>
            {showRequester && <th>Requested by</th>}
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {bookings.map((b) => (
            <tr key={b.id} className="clickable" onClick={() => router.push(`/bookings/${b.id}`)}>
              <td>
                <div className="cell-title">{b.purpose}</div>
                <div className="cell-sub">{b.code}</div>
              </td>
              <td>
                <div className="fw-medium">{b.room.code}</div>
                <div className="cell-sub">{b.room.name}</div>
              </td>
              <td className="text-nowrap">{formatDate(b.startAt)}</td>
              <td className="text-nowrap">
                {formatTime(b.startAt)}–{formatTime(b.endAt)}
              </td>
              {showRequester && (
                <td>
                  <div>{b.requester.name}</div>
                  <div className="cell-sub">{b.requester.role.toLowerCase()}</div>
                </td>
              )}
              <td>
                <StatusPill status={b.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
