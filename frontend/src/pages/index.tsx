import Link from "next/link";
import { Plus } from "react-bootstrap-icons";
import AdminDashboard from "@/components/AdminDashboard";
import Layout from "@/components/Layout";
import UserDashboard from "@/components/UserDashboard";
import { useAuth } from "@/contexts/AuthContext";

/** Every role lands here; admins get the analytics, others their bookings. */
export default function DashboardPage() {
  const { user } = useAuth();
  // "Dr. Budi Santoso" -> "Budi"; admins are greeted by role
  const firstName =
    user?.role === "ADMIN" ? "Admin" : (user?.name.replace(/^(Dr\.|Prof\.|Ir\.)\s*/i, "").split(" ")[0] ?? "");
  return (
    <Layout
      title={`Welcome, ${firstName}!`}
      subtitle={
        user?.role === "ADMIN"
          ? "Here is how the rooms of the department are used."
          : "Here is an overview of your room bookings."
      }
      actions={
        <Link href="/bookings/new" className="btn btn-cta d-none d-md-inline-flex align-items-center gap-1">
          <Plus size={18} /> New booking
        </Link>
      }
    >
      {user?.role === "ADMIN" ? <AdminDashboard /> : <UserDashboard />}
    </Layout>
  );
}
