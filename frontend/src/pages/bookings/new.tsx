import BookingForm from "@/components/BookingForm";
import Layout from "@/components/Layout";

export default function NewBookingPage() {
  return (
    <Layout title="New booking" subtitle="Request a room, and equipment if you need it.">
      <BookingForm />
    </Layout>
  );
}
