import Link from "next/link";
import { useRouter } from "next/router";
import { FormEvent, useEffect, useState } from "react";
import AuthShell from "@/components/AuthShell";
import { Alert } from "@/components/ui";
import { useAuth } from "@/contexts/AuthContext";

export default function RegisterPage() {
  const { user, loading, register } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", nrpNip: "", email: "", password: "", role: "STUDENT" });
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace("/");
  }, [loading, user, router]);

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    // the same rule as the API, checked early for a quicker answer
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,72}$/.test(form.password)) {
      return setError("The password needs 8+ characters with upper case, lower case and a digit.");
    }
    if (form.password !== confirm) return setError("The passwords do not match.");
    setBusy(true);
    setError(null);
    try {
      await register(form);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell title="Create an account" subtitle="Students and lecturers of the department can sign up here.">
      <Alert error={error} />
      <form onSubmit={submit} noValidate>
        <div className="mb-3">
          <label className="form-label">I am a</label>
          <div className="btn-group w-100" role="group">
            {["STUDENT", "LECTURER"].map((role) => (
              <button
                key={role}
                type="button"
                className={`btn ${form.role === role ? "btn-primary" : "btn-outline-primary"}`}
                onClick={() => setForm({ ...form, role })}
              >
                {role === "STUDENT" ? "Student" : "Lecturer"}
              </button>
            ))}
          </div>
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="name">
            Full name
          </label>
          <input id="name" className="form-control" value={form.name} onChange={set("name")} required />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="nrpNip">
            {form.role === "STUDENT" ? "NRP" : "NIP"}
          </label>
          <input id="nrpNip" className="form-control" inputMode="numeric" value={form.nrpNip} onChange={set("nrpNip")} />
        </div>
        <div className="mb-3">
          <label className="form-label" htmlFor="email">
            E-mail
          </label>
          <input id="email" type="email" className="form-control" value={form.email} onChange={set("email")} />
          {form.role === "LECTURER" && <div className="form-text">Lecturers must use their @its.ac.id address.</div>}
        </div>
        <div className="row g-2 mb-4">
          <div className="col-sm-6">
            <label className="form-label" htmlFor="password">
              Password
            </label>
            <input
              id="password"
              type="password"
              className="form-control"
              value={form.password}
              onChange={set("password")}
              autoComplete="new-password"
            />
          </div>
          <div className="col-sm-6">
            <label className="form-label" htmlFor="confirm">
              Repeat password
            </label>
            <input
              id="confirm"
              type="password"
              className="form-control"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div className="form-text">At least 8 characters with upper case, lower case and a digit.</div>
        </div>
        <button className="btn btn-cta w-100 py-2" disabled={busy}>
          {busy ? "Creating…" : "Create account"}
        </button>
      </form>
      <p className="text-center mt-4 mb-0 small">
        Already registered? <Link href="/login">Sign in</Link>
      </p>
    </AuthShell>
  );
}
