import { useState } from "react";
import Layout from "@/components/Layout";
import { Alert, Empty, Loading, Pagination, Panel } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { initials, ROLE_LABEL } from "@/lib/format";
import { Paginated, Role, User } from "@/lib/types";
import { useApi } from "@/lib/useApi";

/** Admin: list users and change their role. */
export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const { data, loading, error, reload } = useApi<Paginated<User>>("/users", { q, role, page, limit: 10 });
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});

  async function changeRole(user: User, newRole: Role) {
    try {
      await api(`/users/${user.id}/role`, { method: "PATCH", body: { role: newRole } });
      setMessage({ success: `${user.name} is now ${ROLE_LABEL[newRole].toLowerCase()}.` });
      reload();
    } catch (err) {
      setMessage({ error: (err as Error).message });
    }
  }

  return (
    <Layout title="Users" subtitle="Everyone with an account, and their role." roles={["ADMIN"]}>
      <Panel
        title="Accounts"
        action={
          <div className="d-flex gap-2">
            <select className="form-select form-select-sm" value={role} onChange={(e) => (setRole(e.target.value), setPage(1))}>
              <option value="">All roles</option>
              <option value="STUDENT">Students</option>
              <option value="LECTURER">Lecturers</option>
              <option value="ADMIN">Admins</option>
            </select>
            <input
              className="form-control form-control-sm"
              placeholder="Name, e-mail, NRP/NIP"
              value={q}
              onChange={(e) => (setQ(e.target.value), setPage(1))}
            />
          </div>
        }
      >
        <Alert error={message.error ?? error} success={message.success} />
        {loading ? (
          <Loading />
        ) : !data?.data.length ? (
          <Empty>No users found.</Empty>
        ) : (
          <>
            <div className="table-responsive">
              <table className="table table-clean">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>NRP / NIP</th>
                    <th>Role</th>
                  </tr>
                </thead>
                <tbody>
                  {data.data.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div className="d-flex align-items-center gap-3">
                          <span className="avatar" style={{ width: 36, height: 36, fontSize: "0.8rem" }}>
                            {initials(u.name)}
                          </span>
                          <div>
                            <div className="cell-title">{u.name}</div>
                            <div className="cell-sub">{u.email}</div>
                          </div>
                        </div>
                      </td>
                      <td>{u.nrpNip}</td>
                      <td style={{ width: 180 }}>
                        <select
                          className="form-select form-select-sm"
                          aria-label={`Role of ${u.name}`}
                          value={u.role}
                          disabled={u.id === me?.id}
                          onChange={(e) => changeRole(u, e.target.value as Role)}
                        >
                          <option value="STUDENT">Student</option>
                          <option value="LECTURER">Lecturer</option>
                          <option value="ADMIN">Admin</option>
                        </select>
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
