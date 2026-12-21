import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { ReactNode, useEffect, useState } from "react";
import {
  BoxSeam,
  Building,
  CalendarCheck,
  CheckSquare,
  Grid1x2,
  Bell,
  BoxArrowRight,
  List,
  People,
  PersonCircle,
  Search,
  DoorOpen,
} from "react-bootstrap-icons";
import { hasRole, useAuth } from "@/contexts/AuthContext";
import { api } from "@/lib/api";
import { initials, ROLE_LABEL } from "@/lib/format";
import { Paginated, Role } from "@/lib/types";
import { Loading } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: ReactNode;
  roles?: Role[];
  badge?: number;
}

/**
 * The app shell: fixed left sidebar + main area with the page header.
 * It also protects the page: guests are sent to /login, and users without
 * one of `roles` see a "no access" message.
 */
export default function Layout({
  title,
  subtitle,
  roles,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  roles?: Role[];
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(router.asPath)}`);
  }, [loading, user, router]);

  // number of requests waiting for me (badge + red dot on the bell)
  useEffect(() => {
    if (!hasRole(user, "LECTURER", "ADMIN")) return;
    api<Paginated<unknown>>("/bookings/approvals", { query: { limit: 1 } })
      .then((res) => setPending(res.meta.total))
      .catch(() => setPending(0));
  }, [user, router.asPath]);

  // close the mobile drawer after navigating
  useEffect(() => setOpen(false), [router.asPath]);

  if (loading || !user) return <Loading />;

  const main: NavItem[] = [
    { href: "/", label: "Dashboard", icon: <Grid1x2 /> },
    { href: "/rooms", label: "Find Rooms", icon: <Search /> },
    { href: "/bookings", label: "My Bookings", icon: <CalendarCheck /> },
    { href: "/approvals", label: "Approvals", icon: <CheckSquare />, roles: ["LECTURER", "ADMIN"], badge: pending },
  ];
  const admin: NavItem[] = [
    { href: "/admin/rooms", label: "Rooms", icon: <Building /> },
    { href: "/admin/equipment", label: "Equipment", icon: <BoxSeam /> },
    { href: "/admin/users", label: "Users", icon: <People /> },
    { href: "/admin/bookings", label: "All Bookings", icon: <List /> },
  ];

  const isActive = (href: string) =>
    href === "/" ? router.pathname === "/" : router.pathname === href || router.pathname.startsWith(`${href}/`);

  const link = (item: NavItem) =>
    (!item.roles || hasRole(user, ...item.roles)) && (
      <Link key={item.href} href={item.href} className={`nav-item-link ${isActive(item.href) ? "active" : ""}`}>
        {item.icon}
        {item.label}
        {!!item.badge && <span className="badge-count">{item.badge}</span>}
      </Link>
    );

  const allowed = !roles || hasRole(user, ...roles);

  return (
    <>
      <Head>
        <title>{`${title} · PinjamRuang`}</title>
      </Head>

      <aside className={`app-sidebar ${open ? "open" : ""}`}>
        <Link href="/" className="brand">
          <span className="brand-icon">
            <DoorOpen size={20} />
          </span>
          <span>
            Pinjam<b>Ruang</b>
          </span>
        </Link>

        <div className="nav-section">Main menu</div>
        {main.map(link)}

        {user.role === "ADMIN" && (
          <>
            <div className="nav-section">Admin</div>
            {admin.map(link)}
          </>
        )}

        <div className="nav-section">Others</div>
        {link({ href: "/profile", label: "Profile", icon: <PersonCircle /> })}
        <button className="nav-item-link" onClick={logout}>
          <BoxArrowRight />
          Logout
        </button>

        <div className="mt-auto pt-4 px-2 small text-secondary">
          Signed in as {ROLE_LABEL[user.role].toLowerCase()}
        </div>
      </aside>
      <div className={`sidebar-backdrop ${open ? "open" : ""}`} onClick={() => setOpen(false)} />

      <main className="app-main">
        <header className="page-header">
          <button className="icon-btn menu-toggle" aria-label="Open menu" onClick={() => setOpen(true)}>
            <List size={20} />
          </button>
          <div className="me-auto">
            <h1>{title}</h1>
            {subtitle && <p className="subtitle">{subtitle}</p>}
          </div>
          {actions}
          <Link href="/rooms" className="icon-btn" aria-label="Find rooms">
            <Search />
          </Link>
          {hasRole(user, "LECTURER", "ADMIN") && (
            <Link href="/approvals" className="icon-btn" aria-label="Approvals">
              <Bell />
              {pending > 0 && <span className="dot" />}
            </Link>
          )}
          <Link href="/profile" className="d-flex align-items-center gap-2 text-decoration-none">
            <span className="avatar">{initials(user.name)}</span>
            <span className="d-none d-xl-block lh-sm">
              <span className="d-block fw-semibold" style={{ color: "var(--navy)" }}>
                {user.name}
              </span>
              <small className="text-secondary">{ROLE_LABEL[user.role]}</small>
            </span>
          </Link>
        </header>

        {allowed ? (
          children
        ) : (
          <div className="panel empty-state">You do not have permission to open this page.</div>
        )}
      </main>
    </>
  );
}
