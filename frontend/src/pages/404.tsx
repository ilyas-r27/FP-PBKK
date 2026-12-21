import Link from "next/link";
import AuthShell from "@/components/AuthShell";

export default function NotFound() {
  return (
    <AuthShell title="Page not found" subtitle="The page you are looking for does not exist.">
      <Link href="/" className="btn btn-cta w-100">
        Back to the dashboard
      </Link>
    </AuthShell>
  );
}
