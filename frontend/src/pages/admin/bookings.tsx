import BookingList from "@/components/BookingList";
import Layout from "@/components/Layout";

export default function AllBookingsPage() {
  return (
    <Layout title="All bookings" subtitle="Every booking in the system." roles={["ADMIN"]}>
      <BookingList scopes={[{ value: "all", label: "Everyone" }]} />
    </Layout>
  );
}
