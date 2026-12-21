import { FormEvent, useState } from "react";
import { Building, Plus, Trash } from "react-bootstrap-icons";
import Layout from "@/components/Layout";
import { Alert, Empty, Loading, Pagination, Panel } from "@/components/ui";
import { api, roomPhotoUrl } from "@/lib/api";
import { Paginated, Room } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const BLANK = { code: "", name: "", building: "", floor: "1", capacity: "30", facilities: "", isActive: true };

/** Admin: create, edit, deactivate/delete rooms and manage their photos. */
export default function AdminRoomsPage() {
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const list = useApi<Paginated<Room>>("/rooms", { includeInactive: true, q, page, limit: 10 });
  const [editing, setEditing] = useState<Room | null>(null);
  const [form, setForm] = useState(BLANK);
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [confirming, setConfirming] = useState<string | null>(null);

  function open(room: Room | null) {
    setEditing(room);
    setForm(
      room
        ? {
            code: room.code,
            name: room.name,
            building: room.building,
            floor: String(room.floor),
            capacity: String(room.capacity),
            facilities: room.facilities.map((f) => f.name).join(", "),
            isActive: room.isActive,
          }
        : BLANK,
    );
    setShowForm(true);
    setMessage({});
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = {
      code: form.code,
      name: form.name,
      building: form.building,
      floor: Number(form.floor),
      capacity: Number(form.capacity),
      facilities: form.facilities
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      isActive: form.isActive,
    };
    try {
      const saved = editing
        ? await api<Room>(`/rooms/${editing.id}`, { method: "PATCH", body })
        : await api<Room>("/rooms", { method: "POST", body });
      setMessage({ success: `Room ${saved.code} saved.` });
      setEditing(saved);
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function remove(room: Room) {
    if (confirming !== room.id) return setConfirming(room.id);
    setConfirming(null);
    try {
      await api(`/rooms/${room.id}`, { method: "DELETE" });
      setMessage({ success: `Room ${room.code} deleted.` });
      if (editing?.id === room.id) setShowForm(false);
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function uploadPhotos(files: FileList | null) {
    if (!editing || !files?.length) return;
    const form = new FormData();
    Array.from(files).forEach((f) => form.append("photos", f));
    try {
      setEditing(await api<Room>(`/rooms/${editing.id}/photos`, { method: "POST", form }));
      setMessage({ success: "Photos uploaded." });
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function removePhoto(photoId: string) {
    if (!editing) return;
    try {
      await api(`/rooms/${editing.id}/photos/${photoId}`, { method: "DELETE" });
      setEditing({ ...editing, photos: editing.photos.filter((p) => p.id !== photoId) });
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  const set = (key: keyof typeof BLANK) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });

  return (
    <Layout
      title="Rooms"
      subtitle="Manage the rooms that can be booked."
      roles={["ADMIN"]}
      actions={
        <button className="btn btn-cta d-inline-flex align-items-center gap-1" onClick={() => open(null)}>
          <Plus size={18} /> Add room
        </button>
      }
    >
      <Alert error={message.error} success={message.success} />
      <div className="row g-4">
        <div className={showForm ? "col-xl-7" : "col-12"}>
          <Panel
            title="All rooms"
            action={
              <input
                className="form-control form-control-sm"
                style={{ maxWidth: 220 }}
                placeholder="Search…"
                value={q}
                onChange={(e) => (setQ(e.target.value), setPage(1))}
              />
            }
          >
            {list.loading ? (
              <Loading />
            ) : !list.data?.data.length ? (
              <Empty>No rooms.</Empty>
            ) : (
              <>
                <div className="table-responsive">
                  <table className="table table-clean">
                    <thead>
                      <tr>
                        <th>Room</th>
                        <th>Building</th>
                        <th>Seats</th>
                        <th>State</th>
                        <th className="text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.data.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <div className="cell-title">{r.code}</div>
                            <div className="cell-sub">
                              {r.name} · {r.photos.length} photo{r.photos.length === 1 ? "" : "s"}
                            </div>
                          </td>
                          <td>
                            {r.building}
                            <div className="cell-sub">floor {r.floor}</div>
                          </td>
                          <td>{r.capacity}</td>
                          <td>
                            <span className={`chip ${r.isActive ? "green" : "red"}`}>{r.isActive ? "Active" : "Maintenance"}</span>
                          </td>
                          <td className="text-end text-nowrap">
                            <button className="btn btn-sm btn-outline-primary me-1" onClick={() => open(r)}>
                              Edit
                            </button>
                            <button className="btn btn-sm btn-outline-danger" onClick={() => remove(r)}>
                              {confirming === r.id ? "Sure?" : "Delete"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination page={list.data.meta.page} totalPages={list.data.meta.totalPages} total={list.data.meta.total} onPage={setPage} />
              </>
            )}
          </Panel>
        </div>

        {showForm && (
          <div className="col-xl-5">
            <Panel
              title={editing ? `Edit ${editing.code}` : "New room"}
              action={
                <button className="btn btn-sm btn-outline-primary" onClick={() => setShowForm(false)}>
                  Close
                </button>
              }
            >
              <form onSubmit={save}>
                <div className="row g-3">
                  <div className="col-5">
                    <label className="form-label">Code</label>
                    <input className="form-control" value={form.code} onChange={set("code")} placeholder="IF-101" />
                  </div>
                  <div className="col-7">
                    <label className="form-label">Name</label>
                    <input className="form-control" value={form.name} onChange={set("name")} />
                  </div>
                  <div className="col-12">
                    <label className="form-label">Building</label>
                    <input className="form-control" value={form.building} onChange={set("building")} />
                  </div>
                  <div className="col-6">
                    <label className="form-label">Floor</label>
                    <input type="number" className="form-control" value={form.floor} onChange={set("floor")} />
                  </div>
                  <div className="col-6">
                    <label className="form-label">Capacity</label>
                    <input type="number" min={1} className="form-control" value={form.capacity} onChange={set("capacity")} />
                  </div>
                  <div className="col-12">
                    <label className="form-label">Facilities (comma separated)</label>
                    <input className="form-control" value={form.facilities} onChange={set("facilities")} placeholder="AC, Projector, Whiteboard" />
                  </div>
                  <div className="col-12">
                    <div className="form-check form-switch">
                      <input
                        className="form-check-input"
                        type="checkbox"
                        id="active"
                        checked={form.isActive}
                        onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                      />
                      <label className="form-check-label" htmlFor="active">
                        Can be booked (off = under maintenance)
                      </label>
                    </div>
                  </div>
                  <div className="col-12">
                    <button className="btn btn-primary w-100">Save room</button>
                  </div>
                </div>
              </form>

              {editing && (
                <>
                  <hr />
                  <h3 className="h6">Photos ({editing.photos.length}/5)</h3>
                  <div className="d-flex flex-wrap gap-2 mb-3">
                    {editing.photos.map((p) => (
                      <div key={p.id} className="position-relative">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={roomPhotoUrl(p.fileName)} alt="" width={96} height={72} className="rounded" style={{ objectFit: "cover" }} />
                        <button
                          className="btn btn-sm btn-danger position-absolute top-0 end-0 p-0 px-1"
                          aria-label="Delete photo"
                          onClick={() => removePhoto(p.id)}
                        >
                          <Trash size={12} />
                        </button>
                      </div>
                    ))}
                    {!editing.photos.length && (
                      <div className="room-photo rounded w-100" style={{ height: 72 }}>
                        <Building size={28} />
                      </div>
                    )}
                  </div>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    className="form-control"
                    onChange={(e) => {
                      uploadPhotos(e.target.files);
                      e.target.value = "";
                    }}
                  />
                  <div className="form-text">JPG, PNG or WEBP, up to 2 MB each, max 5 per room.</div>
                </>
              )}
            </Panel>
          </div>
        )}
      </div>
    </Layout>
  );
}
