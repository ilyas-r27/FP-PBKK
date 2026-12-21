import Link from "next/link";
import { ReactNode } from "react";
import { STATUS_LABEL } from "@/lib/format";
import { BookingStatus } from "@/lib/types";

export function StatusPill({ status }: { status: BookingStatus }) {
  return <span className={`status-pill status-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || action) && (
        <div className="panel-head">
          {title && <h2 className="panel-title">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({
  label,
  value,
  icon,
  chip,
  chipColor = "",
  href,
}: {
  label: string;
  value: ReactNode;
  icon: ReactNode;
  chip?: string;
  chipColor?: "" | "green" | "amber" | "red";
  href?: string;
}) {
  const body = (
    <div className="panel stat-card h-100">
      <div className="label">
        <span className="stat-icon">{icon}</span>
        {label}
      </div>
      <div className="value">{value}</div>
      {chip && <span className={`chip ${chipColor}`}>{chip}</span>}
    </div>
  );
  return href ? (
    <Link href={href} className="text-decoration-none d-block h-100">
      {body}
    </Link>
  ) : (
    body
  );
}

export function Alert({ error, success }: { error?: string | null; success?: string | null }) {
  if (error) return <div className="alert alert-danger py-2">{error}</div>;
  if (success) return <div className="alert alert-success py-2">{success}</div>;
  return null;
}

export function Loading() {
  return (
    <div className="empty-state">
      <div className="spinner-border spinner-border-sm me-2" role="status" />
      Loading…
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty-state">{children}</div>;
}

export function Pagination({
  page,
  totalPages,
  total,
  onPage,
}: {
  page: number;
  totalPages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  if (total === 0) return null;
  // show at most 5 page buttons around the current page
  const first = Math.max(1, Math.min(page - 2, totalPages - 4));
  const pages = Array.from({ length: Math.min(5, totalPages) }, (_, i) => first + i);
  return (
    <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
      <small className="text-secondary">
        Page {page} of {totalPages} · {total} result{total === 1 ? "" : "s"}
      </small>
      <ul className="pagination pagination-sm mb-0">
        <li className={`page-item ${page <= 1 ? "disabled" : ""}`}>
          <button className="page-link" onClick={() => onPage(page - 1)}>
            ‹
          </button>
        </li>
        {pages.map((p) => (
          <li key={p} className={`page-item ${p === page ? "active" : ""}`}>
            <button className="page-link" onClick={() => onPage(p)}>
              {p}
            </button>
          </li>
        ))}
        <li className={`page-item ${page >= totalPages ? "disabled" : ""}`}>
          <button className="page-link" onClick={() => onPage(page + 1)}>
            ›
          </button>
        </li>
      </ul>
    </div>
  );
}
