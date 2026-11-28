"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { FINALE_DATES, formatInr, trackHue, trackTitle, type RsvpStatus } from "@/content/finale";

// The team's finale pass: it fills in as the leader finds the team and ticks who's coming, and
// gets stamped once the organisers approve the RSVP. Same paper ticket as the registration pass.

export type PassCrew = { name: string; role: "Lead" | "Member"; attending: boolean | null };

const STATE: Record<RsvpStatus | "draft", { label: string; tone: string }> = {
  draft: { label: "Draft", tone: "text-muted" },
  not_started: { label: "Awaiting RSVP", tone: "text-muted" },
  submitted: { label: "Pending check", tone: "text-[#eabf48]" },
  rejected: { label: "Needs a fix", tone: "text-[#ff8a7a]" },
  approved: { label: "Confirmed", tone: "text-accent" },
};

export default function FinalePass({
  team,
  crew,
  status,
  amount,
}: {
  team?: { code: string; teamName: string; track: string };
  crew: PassCrew[];
  status: RsvpStatus | "draft";
  amount?: number;
}) {
  const reduced = useReducedMotion();
  const coming = crew.filter((c) => c.attending).length;
  const hue = team ? trackHue(team.track) : "var(--accent)";

  return (
    <div className="theme-dark relative border-2 border-ink shadow-[8px_8px_0_var(--accent)]" aria-label="Your finale pass">
      <div className="flex items-center justify-between border-b border-line px-5 py-3 font-mono text-[10px] uppercase tracking-[0.16em]">
        <span>Finale pass / wHACKiest 2026</span>
        <span className={STATE[status].tone}>{STATE[status].label}</span>
      </div>

      <div className="px-5 pb-5 pt-6">
        <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">Team</p>
        <p className="display-wide mt-1 min-h-[1.1em] break-words text-[clamp(28px,3vw,40px)] uppercase leading-[1.05]">
          {team?.teamName || <span className="text-muted/50">Your team</span>}
        </p>

        <dl className="mt-6 grid grid-cols-[1fr_auto] gap-x-6 gap-y-1 font-mono text-[10px] uppercase tracking-[0.16em]">
          <dt className="text-muted">Track</dt>
          <dt className="text-muted">No.</dt>
          <dd className="flex min-w-0 items-center gap-2 text-sm normal-case tracking-normal">
            <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ background: hue }} />
            <span className="truncate">{team ? trackTitle(team.track) : "—"}</span>
          </dd>
          <dd className="text-sm">{team?.code ?? "—"}</dd>
        </dl>

        <p className="mt-6 flex items-baseline justify-between font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
          <span>Crew</span>
          {crew.length > 0 && (
            <span>
              {coming}/{crew.length} coming
            </span>
          )}
        </p>
        <ol className="mt-2 divide-y divide-line border-y border-line">
          {(crew.length ? crew : [null, null, null]).map((person, i) => (
            <li key={i} className="grid grid-cols-[2ch_1fr_auto] items-baseline gap-3 py-2 text-sm">
              <span className="font-mono text-[10px] text-trace">{String(i + 1).padStart(2, "0")}</span>
              <span className={`truncate ${person && person.attending === false ? "text-muted line-through decoration-muted/60" : ""}`}>
                {person ? person.name : <span aria-hidden="true" className="inline-block h-[0.7em] w-28 bg-current opacity-15" />}
                {person?.role === "Lead" && <span className="ml-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Lead</span>}
              </span>
              <span className="font-mono text-[11px]">
                {person?.attending ? <span className="text-accent">In</span> : person?.attending === false ? <span className="text-muted">Out</span> : <span className="text-muted/50">··</span>}
              </span>
            </li>
          ))}
        </ol>
      </div>

      {/* perforation: notches cut from both edges, a dashed tear line between */}
      <div className="relative h-0 border-t-2 border-dashed border-line">
        <span className="absolute -left-[11px] -top-[10px] size-[18px] rounded-full border-2 border-ink bg-[#fff9ec]" />
        <span className="absolute -right-[11px] -top-[10px] size-[18px] rounded-full border-2 border-ink bg-[#fff9ec]" />
      </div>

      <div className="grid grid-cols-2 gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">Finale</p>
          <p className="mt-1 truncate text-sm">{FINALE_DATES}</p>
          <p className="mt-0.5 truncate text-sm text-muted">RIT, Bengaluru</p>
        </div>
        <div className="min-w-0 text-right">
          <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">Fee</p>
          <p className="mt-1 font-mono text-sm text-accent">{amount ? formatInr(amount) : "—"}</p>
        </div>
      </div>

      <AnimatePresence>
        {status === "approved" && (
          <motion.div
            key="stamp"
            initial={reduced ? false : { scale: 1.8, opacity: 0, rotate: -24 }}
            animate={{ scale: 1, opacity: 1, rotate: -12 }}
            transition={{ type: "spring", stiffness: 420, damping: 18 }}
            className="pointer-events-none absolute right-6 top-20 border-[3px] border-accent bg-[#0c0b0a]/70 px-3 py-1.5 font-mono text-sm font-bold uppercase tracking-[0.2em] text-accent"
          >
            You&apos;re in
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
