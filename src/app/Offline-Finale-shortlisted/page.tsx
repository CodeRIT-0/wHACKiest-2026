import type { Metadata } from "next";
import FinaleShortlist from "@/components/finale/FinaleShortlist";

export const metadata: Metadata = {
  title: "Finalists | wHACKiest 2026",
  description: "The teams in the wHACKiest 2026 offline finale at Ramaiah Institute of Technology, Bengaluru, 01–02 December 2026.",
};

export default function Page() {
  return <FinaleShortlist />;
}
