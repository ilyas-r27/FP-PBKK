import { useRouter } from "next/router";
import BookingForm from "@/components/BookingForm";
import Layout from "@/components/Layout";
import { Alert, Loading } from "@/components/ui";
import { Booking } from "@/lib/types";
import { useApi } from "@/lib/useApi";

export default function EditBookingPage() {
  const router = useRouter();
  const id = typeof router.query.id === "string" ? router.query.id : null;
  const { data, error } = useApi<Booking>(id ? `/bookings/${id}` : null);

  return (
    <Layout title="Edit booking" subtitle={data ? `${data.code} · ${data.room.code}` : undefined}>
      <Alert error={error} />
      {data ? <BookingForm booking={data} /> : !error && <Loading />}
    </Layout>
  );
}
