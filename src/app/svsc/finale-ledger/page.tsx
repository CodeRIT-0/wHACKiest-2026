import type { Metadata } from "next";
import Desk from "@/components/finale/desk/Desk";

// The organisers' finale RSVP desk. Not linked from anywhere and kept out of search (the /svsc
// layout); the password (FINALE_ADMIN_PASSWORD) is what actually guards it.
export const metadata: Metadata = { title: "Desk | wHACKiest 2026", robots: { index: false, follow: false, nocache: true } };

export default function Page() {
  return (
    <section className="mx-auto min-h-[80vh] max-w-[1280px] px-4 py-14 sm:px-6 md:py-20">
      <Desk />
    </section>
  );
}
