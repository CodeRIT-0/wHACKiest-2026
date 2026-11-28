import { RSVP_LABEL, type RsvpStatus } from "@/content/finale";

// Small pieces shared across the organisers' desk.

export const deskButton =
  "inline-flex items-center justify-center gap-2 border-2 border-ink bg-bg px-3.5 py-2 text-xs font-bold uppercase tracking-[0.06em] transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace disabled:cursor-not-allowed disabled:opacity-50";

const BADGE: Record<RsvpStatus, string> = {
  not_started: "border border-line text-muted",
  submitted: "bg-[#eabf48] text-[#050505]",
  approved: "bg-[#b6d8c0] text-[#050505]",
  rejected: "bg-[#f4c4bb] text-[#050505]",
};

export function RsvpBadge({ status }: { status: RsvpStatus }) {
  return <span className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.08em] ${BADGE[status]}`}>{RSVP_LABEL[status]}</span>;
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });
