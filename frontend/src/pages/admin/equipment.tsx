import { FormEvent, useState } from "react";
import { BoxSeam, Plus } from "react-bootstrap-icons";
import Layout from "@/components/Layout";
import { Alert, Empty, Loading, Pagination, Panel } from "@/components/ui";
import { api, equipmentPhotoUrl } from "@/lib/api";
import { Equipment, Paginated } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const BLANK = { name: "", description: "", totalQuantity: "1", isActive: true };

/** Admin: equipment that can be borrowed together with a room. */
export default function AdminEquipmentPage() {
  const [page, setPage] = useState(1);
  const list = useApi<Paginated<Equipment>>("/equipment", { includeInactive: true, page, limit: 10 });
  const [editing, setEditing] = useState<Equipment | null>(null);
  const [form, setForm] = useState(BLANK);
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [confirming, setConfirming] = useState<string | null>(null);

  function open(item: Equipment | null) {
    setEditing(item);
    setForm(
      item
        ? { name: item.name, description: item.description ?? "", totalQuantity: String(item.totalQuantity), isActive: item.isActive }
        : BLANK,
    );
    setShowForm(true);
    setMessage({});
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = { ...form, totalQuantity: Number(form.totalQuantity) };
    try {
      const saved = editing
        ? await api<Equipment>(`/equipment/${editing.id}`, { method: "PATCH", body })
        : await api<Equipment>("/equipment", { method: "POST", body });
      setEditing(saved);
      setMessage({ success: `${saved.name} saved.` });
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function remove(item: Equipment) {
    if (confirming !== item.id) return setConfirming(item.id);
    setConfirming(null);
    try {
      await api(`/equipment/${item.id}`, { method: "DELETE" });
      setMessage({ success: `${item.name} deleted.` });
      if (editing?.id === item.id) setShowForm(false);
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  async function uploadPhoto(file: File | undefined) {
    if (!editing || !file) return;
    const form = new FormData();
    form.set("photo", file);
    try {
      setEditing(await api<Equipment>(`/equipment/${editing.id}/photo`, { method: "PUT", form }));
      setMessage({ success: "Photo updated." });
      list.reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  return (
    <Layout
      title="Equipment"
      subtitle="Projectors, microphones and other items that can be borrowed."
      roles={["ADMIN"]}
      actions={
        <button className="btn btn-cta d-inline-flex align-items-center gap-1" onClick={() => open(null)}>
          <Plus size={18} /> Add item
        </button>
      }
    >
      <Alert error={message.error} success={message.success} />
      <div className="row g-4">
        <div className={showForm ? "col-xl-7" : "col-12"}>
          <Panel title="Inventory">
            {list.loading ? (
              <Loading />
            ) : !list.data?.data.length ? (
              <Empty>No equipment yet.</Empty>
            ) : (
              <>
                <div className="table-responsive">
                  <table className="table table-clean">
                    <thead>
                      <tr>
                        <th>Item</th>
                        <th>Total</th>
                        <th>State</th>
                        <th className="text-end">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.data.data.map((item) => (
                        <tr key={item.id}>
                          <td>
                            <div className="d-flex align-items-center gap-3">
                              <div className="room-photo rounded" style={{ width: 48, height: 48 }}>
                                {item.photoFileName ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={equipmentPhotoUrl(item.photoFileName)} alt="" />
                                ) : (
                                  <BoxSeam />
                                )}
                              </div>
                              <div>
                                <div className="cell-title">{item.name}</div>
                                <div className="cell-sub">{item.description}</div>
                              </div>
                            </div>
                          </td>
                          <td>{item.totalQuantity}</td>
                          <td>
                            <span className={`chip ${item.isActive ? "green" : "red"}`}>{item.isActive ? "Active" : "Inactive"}</span>
                          </td>
                          <td className="text-end text-nowrap">
                            <button className="btn btn-sm btn-outline-primary me-1" onClick={() => open(item)}>
                              Edit
                            </button>
                            <button className="btn btn-sm btn-outline-danger" onClick={() => remove(item)}>
                              {confirming === item.id ? "Sure?" : "Delete"}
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
              title={editing ? `Edit ${editing.name}` : "New item"}
              action={
                <button className="btn btn-sm btn-outline-primary" onClick={() => setShowForm(false)}>
                  Close
                </button>
              }
            >
              <form onSubmit={save}>
                <div className="mb-3">
                  <label className="form-label">Name</label>
                  <input className="form-control" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </div>
                <div className="mb-3">
                  <label className="form-label">Description</label>
                  <input
                    className="form-control"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
                <div className="mb-3">
                  <label className="form-label">Total quantity</label>
                  <input
                    type="number"
                    min={0}
                    className="form-control"
                    value={form.totalQuantity}
                    onChange={(e) => setForm({ ...form, totalQuantity: e.target.value })}
                  />
                </div>
                <div className="form-check form-switch mb-3">
                  <input
                    className="form-check-input"
                    type="checkbox"
                    id="eq-active"
                    checked={form.isActive}
                    onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                  />
                  <label className="form-check-label" htmlFor="eq-active">
                    Can be borrowed
                  </label>
                </div>
                <button className="btn btn-primary w-100">Save item</button>
              </form>
              {editing && (
                <>
                  <hr />
                  <label className="form-label">Photo</label>
                  {editing.photoFileName && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={equipmentPhotoUrl(editing.photoFileName)} alt="" className="d-block rounded mb-2" style={{ maxHeight: 140 }} />
                  )}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="form-control"
                    onChange={(e) => {
                      uploadPhoto(e.target.files?.[0]);
                      e.target.value = "";
                    }}
                  />
                  <div className="form-text">JPG, PNG or WEBP up to 2 MB. Replaces the current photo.</div>
                </>
              )}
            </Panel>
          </div>
        )}
      </div>
    </Layout>
  );
}
