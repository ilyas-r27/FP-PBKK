import Layout from "@/components/Layout";
import { Panel } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";
import { initials, ROLE_LABEL } from "@/lib/format";

export default function ProfilePage() {
  const { user, logout } = useAuth();
  if (!user) return <Layout title="Profile">{null}</Layout>;
  return (
    <Layout title="Profile" subtitle="Your account details.">
      <div className="row">
        <div className="col-lg-6">
          <Panel>
            <div className="d-flex align-items-center gap-3 mb-4">
              <span className="avatar" style={{ width: 64, height: 64, fontSize: "1.3rem" }}>
                {initials(user.name)}
              </span>
              <div>
                <h2 className="h5 mb-0">{user.name}</h2>
                <span className="chip">{ROLE_LABEL[user.role]}</span>
              </div>
            </div>
            <dl className="row mb-4">
              <dt className="col-4 text-secondary fw-medium">E-mail</dt>
              <dd className="col-8">{user.email}</dd>
              <dt className="col-4 text-secondary fw-medium">{user.role === "STUDENT" ? "NRP" : "NIP"}</dt>
              <dd className="col-8">{user.nrpNip}</dd>
            </dl>
            <p className="small text-secondary">Roles are changed by an admin. Notifications are sent to your e-mail.</p>
            <button className="btn btn-outline-danger" onClick={logout}>
              Log out
            </button>
          </Panel>
        </div>
      </div>
    </Layout>
  );
}
