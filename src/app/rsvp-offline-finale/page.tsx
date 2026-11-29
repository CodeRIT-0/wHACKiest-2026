import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RsvpFlow from "@/components/finale/RsvpFlow";
import { FINALE_DATES, RSVP_PAGE_ENABLED } from "@/content/finale";

// RSVP + payment for teams shortlisted to the offline finale. Shared with teams by email and the
// WhatsApp community; kept out of search like /uplink.
export const metadata: Metadata = {
  title: "Finale RSVP | wHACKiest 2026",
  description: "Shortlisted teams: confirm who's coming to the wHACKiest 2026 offline finale and pay the finale fee.",
  robots: { index: false, follow: false },
};

export default function Page() {
  if (!RSVP_PAGE_ENABLED) notFound();
  return (
    <section className="mx-auto min-h-[80vh] max-w-[1100px] px-4 pb-16 pt-28 sm:px-6 md:py-24">
      <header className="mb-12 border-b-2 border-ink pb-10">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-trace">Offline finale / RSVP</p>
        <h1 className="display-wide mt-3 text-[clamp(40px,7vw,88px)] uppercase leading-[0.9]">
          Lock in
          <br />
          your seat<span className="text-accent">.</span>
        </h1>
        <p className="mt-6 max-w-[56ch]">
          Made the shortlist? Find your team, tick who&apos;s coming to Ramaiah Institute of Technology on {FINALE_DATES}, and pay the finale fee. The team leader fills this in, once, for the whole team.
        </p>
      </header>

      <RsvpFlow />
    </section>
  );
}
