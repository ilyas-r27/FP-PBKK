import Link from "next/link";
import { Plus } from "react-bootstrap-icons";
import BookingList from "@/components/BookingList";
import Layout from "@/components/Layout";
import { useAuth } from "@/contexts/AuthContext";

export default function MyBookingsPage() {
  const { user } = useAuth();
  const scopes = [{ value: "mine", label: "My requests" }];
  if (user?.role === "LECTURER") scopes.push({ value: "supervising", label: "My students" });

  return (
    <Layout
      title="My bookings"
      subtitle="Everything you have requested, with its current status."
      actions={
        <Link href="/bookings/new" className="btn btn-cta d-inline-flex align-items-center gap-1">
          <Plus size={18} /> New booking
        </Link>
      }
    >
      {user && <BookingList key={user.role} scopes={scopes} />}
    </Layout>
  );
}
