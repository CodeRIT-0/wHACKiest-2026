import RoutePage from "@/components/RoutePage";

export const metadata = { title: "Fees | wHACKiest 2026" };

// Kept so older links to /payments still land somewhere useful.
export default function Page() {
  return <RoutePage title="Fees" text="Registration and the ideathon round are free. Teams shortlisted for the offline hackathon pay a participation fee of ₹100 per participant. The RSVP and payment link is emailed to shortlisted teams." />;
}
