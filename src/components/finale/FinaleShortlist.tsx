"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "@phosphor-icons/react";
import { FINALE_DATES, RSVP_PAGE_ENABLED, TRACK_CODES, trackFor, trackHue, trackTitle } from "@/content/finale";
import { contactMailto } from "@/lib/contact";

// The public list of teams in the offline finale. Empty until the organisers publish it from the desk.

type Team = { code: string; teamName: string; track: string; leader: string; size: number };
type Load = { kind: "loading" } | { kind: "error" } | { kind: "hidden" } | { kind: "ready"; teams: Team[]; scope: "approved" | "shortlisted" };

const pad = (n: number) => String(n).padStart(2, "0");

export default function FinaleShortlist() {
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    fetch("/api/finale/announced", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (!alive) return;
        if (!json.success) setLoad({ kind: "error" });
        else if (!json.published) setLoad({ kind: "hidden" });
        else setLoad({ kind: "ready", teams: json.data, scope: json.scope });
      })
      .catch(() => alive && setLoad({ kind: "error" }));
    return () => {
      alive = false;
    };
  }, []);

  const teams = useMemo(() => (load.kind === "ready" ? load.teams : []), [load]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? teams.filter((t) => [t.teamName, t.leader, t.code].some((v) => v.toLowerCase().includes(q))) : teams;
  }, [teams, query]);
  const groups = TRACK_CODES.map((code) => ({ code, teams: visible.filter((t) => t.track === code) })).filter((g) => g.teams.length);

  return (
    <section className="relative overflow-hidden px-4 pb-16 pt-28 sm:px-6 md:py-24">
      <div className="relative mx-auto max-w-[1100px]">
        <header className="grid items-end gap-8 border-b-2 border-ink pb-10 md:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-trace">Offline finale / {FINALE_DATES}</p>
            <h1 className="display-wide mt-3 text-[clamp(40px,7vw,88px)] uppercase leading-[0.9]">
              The final
              <br />
              cut<span className="text-accent">.</span>
            </h1>
            <p className="mt-6 max-w-[52ch]">
              The teams building for 24 hours at Ramaiah Institute of Technology, Bengaluru. Congratulations to every one of them, and thank you to everyone who sent an idea in.
            </p>
          </div>
          {load.kind === "ready" && (
            <div className="md:text-right" aria-label={`${teams.length} teams`}>
              <p aria-hidden="true" className="display-wide text-[clamp(96px,16vw,200px)] leading-[0.8] text-transparent [-webkit-text-stroke:2px_var(--fg)]">
                {pad(teams.length)}
              </p>
              <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.16em] text-muted">Teams in the finale</p>
            </div>
          )}
        </header>

        {load.kind === "loading" && <p className="py-20 text-center text-sm text-muted">Loading the finalists…</p>}

        {(load.kind === "hidden" || load.kind === "error") && (
          <div className="mt-12 border-2 border-ink bg-bg p-6 shadow-[8px_8px_0_var(--accent)] md:p-10">
            <h2 className="display-wide text-3xl uppercase leading-[0.95] md:text-4xl">
              {load.kind === "hidden" ? "The final list is on its way" : "The list didn't load"}
              <span className="text-accent">.</span>
            </h2>
            <p className="mt-4 max-w-[52ch] text-muted">
              {load.kind === "hidden"
                ? `It goes up here once every shortlisted team has confirmed and paid.${RSVP_PAGE_ENABLED ? " Shortlisted teams: send your RSVP now so you're on it." : ""}`
                : "Reload the page in a moment. If it keeps happening, the announcements page has the news too."}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              {RSVP_PAGE_ENABLED && (
                <Link href="/rsvp-offline-finale" className="inline-flex items-center gap-2 border-2 border-ink bg-accent px-5 py-3 text-[13px] font-bold uppercase tracking-[0.04em] text-[#050505] shadow-[4px_4px_0_var(--fg)]">
                  RSVP for the finale <ArrowUpRight size={15} weight="bold" />
                </Link>
              )}
              <Link href="/announcements" className="inline-flex items-center gap-2 border-2 border-ink px-5 py-3 text-[13px] font-bold uppercase tracking-[0.04em]">
                Announcements
              </Link>
            </div>
          </div>
        )}

        {load.kind === "ready" && teams.length === 0 && <p className="py-20 text-center text-sm text-muted">The finalists will be listed here shortly.</p>}

        {load.kind === "ready" && teams.length > 0 && (
          <>
            <div className="mt-8 flex flex-col gap-3 border-b border-line pb-6 sm:flex-row sm:items-center sm:justify-between">
              <label className="w-full sm:max-w-sm">
                <span className="sr-only">Find a team</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find your team"
                  className="w-full border-2 border-ink bg-bg px-3.5 py-2.5 text-sm outline-none transition-shadow placeholder:text-muted/70 focus:shadow-[4px_4px_0_var(--trace)]"
                />
              </label>
              <ul className="flex flex-wrap gap-x-5 gap-y-2 font-mono text-[11px] uppercase tracking-[0.14em]" aria-label="Teams per track">
                {TRACK_CODES.map((code) => (
                  <li key={code} className="flex items-center gap-2">
                    <span aria-hidden="true" className="size-2.5 rounded-full" style={{ background: trackHue(code) }} />
                    {trackTitle(code)} <span className="text-muted">{pad(teams.filter((t) => t.track === code).length)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div aria-live="polite">
              {groups.length === 0 && <p className="py-16 text-center text-sm text-muted">No finalist matches that. Check the spelling, or try the team number.</p>}
              {groups.map((group) => {
                const track = trackFor(group.code);
                return (
                  <section key={group.code} aria-labelledby={`track-${group.code}`} className="mt-14">
                    <div className="flex items-end justify-between gap-4 border-b-2 border-ink pb-3" style={{ "--hue": trackHue(group.code) } as React.CSSProperties}>
                      <div className="flex items-center gap-4">
                        <span aria-hidden="true" className="h-10 w-2.5 bg-[var(--hue)]" />
                        <div>
                          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{track?.tagline}</p>
                          <h2 id={`track-${group.code}`} className="display-wide text-2xl uppercase leading-none md:text-3xl">
                            {trackTitle(group.code)}
                          </h2>
                        </div>
                      </div>
                      <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted">{pad(group.teams.length)} {group.teams.length === 1 ? "team" : "teams"}</span>
                    </div>
                    <ol className="grid md:grid-cols-2 md:gap-x-10">
                      {group.teams.map((t) => (
                        <li key={t.code} className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-3 border-b border-line py-3.5">
                          <span className="font-mono text-xs font-bold text-trace">{t.code}</span>
                          <div className="min-w-0">
                            <p className="truncate text-lg font-bold tracking-[-0.02em]">{t.teamName}</p>
                            <p className="truncate text-xs text-muted">
                              Led by {t.leader} · {t.size} {t.size === 1 ? "member" : "members"}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </section>
                );
              })}
            </div>

            <p className="mt-14 max-w-2xl text-sm leading-6 text-muted">
              {load.scope === "approved"
                ? "Every team here has confirmed its RSVP and paid the finale fee."
                : "Shortlisted? Confirm your seat on the RSVP page if you haven't yet."}{" "}
              Reporting time and the schedule are on the{" "}
              <Link href="/announcements" className="font-semibold text-ink underline decoration-accent underline-offset-4 hover:text-accent">
                announcements page
              </Link>
              . Questions?{" "}
              <a href={contactMailto("wHACKiest 2026 finale")} className="font-semibold text-ink underline decoration-accent underline-offset-4 hover:text-accent">
                Get in touch
              </a>
              .
            </p>
          </>
        )}

        <p className="mt-16 max-w-2xl border-t border-line pt-6 text-2xl font-black uppercase leading-[0.95] tracking-[-0.05em] md:text-4xl">
          See you at
          <br />
          <span className="text-accent">the finale.</span>
        </p>
      </div>
    </section>
  );
}
