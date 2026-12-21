import Head from "next/head";
import { ReactNode } from "react";
import { DoorOpen } from "react-bootstrap-icons";

/** Centered card on the blue ITS gradient, used by login and register. */
export default function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <Head>
        <title>{`${title} · PinjamRuang`}</title>
      </Head>
      <div className="auth-card">
        <div className="d-flex align-items-center gap-2 mb-4">
          <span className="brand-icon">
            <DoorOpen size={20} />
          </span>
          <span className="fw-bold fs-5" style={{ color: "var(--navy)" }}>
            Pinjam<span style={{ color: "var(--blue)" }}>Ruang</span>
          </span>
        </div>
        <h1 className="h4 mb-1">{title}</h1>
        <p className="text-secondary mb-4">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}
