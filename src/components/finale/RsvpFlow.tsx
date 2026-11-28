"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, MagnifyingGlass } from "@phosphor-icons/react";
import { FINALE_DATES, amountDue, formatInr, trackHue, trackTitle, type SearchHit, type TeamView } from "@/content/finale";
import { contactMailto } from "@/lib/contact";
import { Field, inputClass } from "@/components/register/form-ui";
import FinalePass, { type PassCrew } from "./FinalePass";
import RsvpForm from "./RsvpForm";

// The finale RSVP, start to finish:
// 1. find the team (team name, leader name, or any member's email or phone)
// 2. prove it's yours with the leader's registered email or phone → a 2-hour RSVP token
// 3. tick who's coming, pay the track's QR, send the proof; then follow the review here

const TOKEN_KEY = "whackiest_finale_rsvp";
const store = {
  get: () => {
    try {
      return sessionStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (v: string | null) => {
    try {
      if (v) sessionStorage.setItem(TOKEN_KEY, v);
      else sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      /* private mode: the session just won't survive a reload */
    }
  },
};

const ist = (iso: string) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "numeric", minute: "2-digit" });

function Step({ index, title, done, active, summary, onChange, children }: { index: number; title: string; done: boolean; active: boolean; summary?: ReactNode; onChange?: () => void; children?: ReactNode }) {
  return (
    <section aria-labelledby={`rsvp-step-${index}`} className={`relative border-t-2 pt-6 ${active || done ? "border-ink" : "border-line"}`}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`grid size-8 shrink-0 place-items-center border-2 font-mono text-xs transition-colors duration-300 ${
            done ? "border-ink bg-accent shadow-[2px_2px_0_var(--fg)]" : active ? "border-ink bg-panel" : "border-line text-muted"
          }`}
        >
          {String(index).padStart(2, "0")}
        </span>
        <h2 id={`rsvp-step-${index}`} className={`text-xl font-bold uppercase tracking-[-0.02em] md:text-2xl ${active || done ? "" : "text-muted"}`}>
          {title}
          {done && <span className="sr-only"> (done)</span>}
        </h2>
        {done && onChange && (
          <button type="button" onClick={onChange} className="ml-auto font-mono text-[11px] uppercase tracking-[0.14em] text-muted underline underline-offset-4 hover:text-ink">
            Change
          </button>
        )}
      </div>
      {done && summary && <div className="mt-3 pl-11 text-sm text-muted">{summary}</div>}
      {active && <div className="mt-6">{children}</div>}
    </section>
  );
}

function Notice({ tone = "plain", title, children }: { tone?: "plain" | "good" | "warn" | "bad"; title: string; children: ReactNode }) {
  const shadow = { plain: "var(--fg)", good: "var(--accent)", warn: "#eabf48", bad: "#b42318" }[tone];
  return (
    <div role={tone === "bad" ? "alert" : "status"} className="border-2 border-ink bg-bg p-5 md:p-6" style={{ boxShadow: `6px 6px 0 ${shadow}` }}>
      <h3 className="text-xl font-bold uppercase tracking-[-0.02em]">{title}</h3>
      <div className="mt-2 grid gap-3 text-sm leading-6 text-muted [&_strong]:text-ink">{children}</div>
    </div>
  );
}

const linkButton =
  "inline-flex items-center gap-2 border-2 border-ink bg-bg px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.12em] transition-colors hover:bg-accent focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace disabled:opacity-50";

export default function RsvpFlow() {
  const [booting, setBooting] = useState(true);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [more, setMore] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [picked, setPicked] = useState<SearchHit | null>(null);
  const [identifier, setIdentifier] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [token, setToken] = useState<string | null>(null);
  const [team, setTeam] = useState<TeamView | null>(null);
  const [crew, setCrew] = useState<string[] | null>(null);
  const [editing, setEditing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const stepThree = useRef<HTMLDivElement>(null);

  const signOut = useCallback((message?: string) => {
    store.set(null);
    setToken(null);
    setTeam(null);
    setCrew(null);
    setPicked(null);
    setIdentifier("");
    setEditing(false);
    setNotice(message ?? null);
  }, []);

  const loadTeam = useCallback(
    (withToken: string) =>
      fetch("/api/finale/team", { headers: { Authorization: `Bearer ${withToken}` }, cache: "no-store" })
        .then((res) => res.json())
        .then((json) => {
          if (json.success) {
            setTeam(json.team);
            return true;
          }
          signOut(json.expired ? "Your session ran out. Find your team again to pick up where you left off." : json.error);
          return false;
        }),
    [signOut],
  );

  // pick up a session from earlier in this tab
  useEffect(() => {
    let alive = true;
    const saved = store.get();
    (saved ? loadTeam(saved).then((ok) => ok && alive && setToken(saved)) : Promise.resolve())
      .catch(() => signOut())
      .finally(() => alive && setBooting(false));
    return () => {
      alive = false;
    };
  }, [loadTeam, signOut]);

  // while the RSVP waits for review, coming back to the tab checks for the decision
  useEffect(() => {
    if (!token || team?.rsvp.status !== "submitted") return;
    const onFocus = () => document.visibilityState === "visible" && loadTeam(token).catch(() => {});
    document.addEventListener("visibilitychange", onFocus);
    return () => document.removeEventListener("visibilitychange", onFocus);
  }, [token, team?.rsvp.status, loadTeam]);

  async function search(event: React.FormEvent) {
    event.preventDefault();
    if (searching) return;
    setSearching(true);
    setSearchError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/finale/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: query }) });
      const json = await res.json();
      if (json.success) {
        setHits(json.data);
        setMore(json.more ?? 0);
      } else {
        setHits(null);
        setSearchError(json.error ?? "Search didn't work. Try again.");
      }
    } catch {
      setSearchError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setSearching(false);
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    if (!picked || verifying) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const res = await fetch("/api/finale/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: picked.id, identifier }) });
      const json = await res.json();
      if (json.success) {
        store.set(json.token);
        setToken(json.token);
        setTeam(json.team);
        requestAnimationFrame(() => stepThree.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
      } else setVerifyError(json.error ?? "That didn't work. Try again.");
    } catch {
      setVerifyError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function refresh() {
    if (!token) return;
    setRefreshing(true);
    await loadTeam(token).catch(() => {});
    setRefreshing(false);
  }

  const passCrew: PassCrew[] = team
    ? team.members.map((m) => ({ name: m.name, role: m.role, attending: crew ? crew.includes(m.id) : m.attending }))
    : [];
  const passStatus = team ? (editing ? "draft" : team.rsvp.status) : "draft";
  const passAmount = team?.payment ? amountDue(team.payment.fee, passCrew.filter((c) => c.attending).length || passCrew.length) : undefined;

  const found = Boolean(team);
  const verifyingStep = Boolean(picked) && !found;

  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
      <div className="grid min-w-0 content-start gap-10">
        {notice && (
          <p role="status" className="border-2 border-ink bg-[#eabf48]/25 px-4 py-3 text-sm">
            {notice}
          </p>
        )}

        {/* 1 · find */}
        <Step
          index={1}
          title="Find your team"
          done={Boolean(picked) || found}
          active={!booting && !picked && !found}
          summary={(team ?? picked) && <>{(team ?? picked)!.teamName} · {(team ?? picked)!.code}</>}
          onChange={() => signOut()}
        >
          <form onSubmit={search} role="search" className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field id="rsvp-search" label="Team name, leader name, email or phone" error={searchError ?? undefined}>
              <input
                id="rsvp-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="e.g. Byte By Byte"
                aria-invalid={searchError ? true : undefined}
                aria-describedby={searchError ? "rsvp-search-error" : undefined}
                className={inputClass}
              />
            </Field>
            <button type="submit" disabled={searching} className={`${linkButton} self-end justify-center bg-ink py-3.5 text-bg hover:text-ink`}>
              <MagnifyingGlass size={15} weight="bold" />
              {searching ? "Searching…" : "Search"}
            </button>
          </form>

          <div aria-live="polite">
            {hits && hits.length === 0 && (
              <p className="mt-6 text-sm text-muted">
                No team matches that. Try the exact team name from your shortlist email, or the leader&apos;s email or phone number.
              </p>
            )}
            {hits && hits.length > 0 && (
              <ul className="mt-6 grid gap-2">
                {hits.map((hit) => (
                  <li key={hit.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setPicked(hit);
                        setVerifyError(null);
                      }}
                      className="group grid w-full grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-4 border-2 border-ink bg-bg px-4 py-3 text-left transition-[translate,box-shadow,background-color] duration-150 hover:translate-x-[-2px] hover:translate-y-[-2px] hover:bg-panel focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace"
                      style={{ "--hue": trackHue(hit.track) } as React.CSSProperties}
                    >
                      <span className="font-mono text-xs font-bold text-trace">{hit.code}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-bold tracking-[-0.01em]">{hit.teamName}</span>
                        <span className="mt-0.5 flex items-center gap-2 truncate text-xs text-muted">
                          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[var(--hue)]" />
                          {trackTitle(hit.track)} · led by {hit.leader} · {hit.size} members
                        </span>
                      </span>
                      <span aria-hidden="true" className="font-mono text-xs uppercase tracking-[0.12em] text-muted transition-colors group-hover:text-ink">
                        This one
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {more > 0 && <p className="mt-3 text-xs text-muted">{more} more match. Add a few letters to narrow it down.</p>}
          </div>
        </Step>

        {/* 2 · verify */}
        <Step index={2} title="Confirm you're the leader" done={found} active={verifyingStep} summary={found && <>Verified as the team leader</>}>
          {picked && (
            <form onSubmit={verify} className="grid gap-5">
              <p className="text-sm leading-6">
                Enter the email or phone number the leader of <strong>{picked.teamName}</strong> registered with
                {picked.hint && (
                  <>
                    {" "}
                    (<span className="font-mono text-xs">{picked.hint}</span>)
                  </>
                )}
                . Only the leader can RSVP for the team.
              </p>
              <Field id="rsvp-identifier" label="Leader's email or phone" error={verifyError ?? undefined}>
                <input
                  id="rsvp-identifier"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setVerifyError(null);
                  }}
                  autoComplete="email"
                  spellCheck={false}
                  placeholder="you@college.edu or 98xxxxxxxx"
                  aria-invalid={verifyError ? true : undefined}
                  aria-describedby={verifyError ? "rsvp-identifier-error" : undefined}
                  className={inputClass}
                />
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={verifying || !identifier.trim()} className={`${linkButton} bg-ink text-bg hover:text-ink`}>
                  {verifying ? "Checking…" : "Open our RSVP"}
                </button>
                <button type="button" onClick={() => setPicked(null)} className="inline-flex items-center gap-1.5 text-sm text-muted underline underline-offset-4 hover:text-ink">
                  <ArrowLeft size={14} /> Not our team
                </button>
              </div>
            </form>
          )}
        </Step>

        {/* 3 · confirm & pay */}
        <div ref={stepThree} className="scroll-mt-28">
          <Step index={3} title="Confirm & pay" done={false} active={found}>
            {team && token && (
              <TeamStage
                team={team}
                token={token}
                editing={editing}
                refreshing={refreshing}
                onEdit={() => setEditing(true)}
                onRefresh={refresh}
                onCrewChange={setCrew}
                onSubmitted={(next) => {
                  setTeam(next);
                  setCrew(null);
                  setEditing(false);
                  requestAnimationFrame(() => stepThree.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
                }}
                onExpired={signOut}
              />
            )}
          </Step>
        </div>

        <p className="text-sm text-muted">
          Wrong details on your team, or stuck?{" "}
          <a href={contactMailto("wHACKiest 2026 finale RSVP")} className="font-semibold text-ink underline decoration-accent underline-offset-4 hover:text-accent">
            Write to the organisers
          </a>{" "}
          with your team number.
        </p>
      </div>

      <aside className={`${found ? "order-first" : "hidden"} lg:sticky lg:top-28 lg:order-none lg:block lg:self-start`}>
        <FinalePass team={team ?? picked ?? undefined} crew={passCrew} status={passStatus} amount={passAmount} />
        {team && (
          <button type="button" onClick={() => signOut()} className="mt-6 font-mono text-[11px] uppercase tracking-[0.14em] text-muted underline underline-offset-4 hover:text-ink">
            Not your team? Sign out
          </button>
        )}
      </aside>
    </div>
  );
}

function TeamStage({
  team,
  token,
  editing,
  refreshing,
  onEdit,
  onRefresh,
  onCrewChange,
  onSubmitted,
  onExpired,
}: {
  team: TeamView;
  token: string;
  editing: boolean;
  refreshing: boolean;
  onEdit: () => void;
  onRefresh: () => void;
  onCrewChange: (attending: string[]) => void;
  onSubmitted: (team: TeamView) => void;
  onExpired: (message: string) => void;
}) {
  const { rsvp } = team;
  const form = <RsvpForm key={rsvp.submittedAt ?? "new"} team={team} token={token} onCrewChange={onCrewChange} onSubmitted={onSubmitted} onExpired={onExpired} />;

  if (team.status === "Waitlisted")
    return (
      <Notice tone="warn" title="You're on the waitlist">
        <p>
          <strong>{team.teamName}</strong> is on the waitlist for the finale. If a shortlisted team drops out, we&apos;ll email the leader and this page will open for you. There&apos;s nothing to pay yet.
        </p>
      </Notice>
    );
  if (team.status === "Withdrawn")
    return (
      <Notice tone="bad" title="This team has withdrawn">
        <p>Our records show {team.teamName} won&apos;t take part in the finale. If that&apos;s a mistake, write to the organisers with your team number.</p>
      </Notice>
    );

  if (rsvp.status === "approved")
    return (
      <Notice tone="good" title="You're confirmed for the finale">
        <p>
          Payment verified and RSVP approved. See you at Ramaiah Institute of Technology on <strong>{FINALE_DATES}</strong>.
        </p>
        <p>Everyone attending needs their college ID at check-in. Reporting time and the schedule will be emailed to the leader and posted on the announcements page.</p>
        {rsvp.payment && (
          <p className="font-mono text-xs">
            {formatInr(rsvp.payment.amountPaid)} · txn {rsvp.payment.transactionId}
          </p>
        )}
      </Notice>
    );

  const summary = rsvp.payment && (
    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 font-mono text-xs">
      <dt>Sent</dt>
      <dd className="text-ink">{rsvp.submittedAt ? ist(rsvp.submittedAt) : "—"}</dd>
      <dt>Amount</dt>
      <dd className="text-ink">{formatInr(rsvp.payment.amountPaid)}</dd>
      <dt>Txn ID</dt>
      <dd className="break-all text-ink">{rsvp.payment.transactionId}</dd>
    </dl>
  );

  if (rsvp.status === "submitted" && !editing)
    return (
      <Notice tone="warn" title="RSVP received, payment being checked">
        <p>We match every payment against our account by hand, usually within a day. This page updates when we approve it, and we&apos;ll email the leader if anything needs fixing.</p>
        {summary}
        <div className="flex flex-wrap gap-3 pt-1">
          <button type="button" onClick={onRefresh} disabled={refreshing} className={linkButton}>
            {refreshing ? "Checking…" : "Check status"}
          </button>
          {team.open && (
            <button type="button" onClick={onEdit} className={linkButton}>
              Update RSVP
            </button>
          )}
        </div>
      </Notice>
    );

  if (!team.open)
    return (
      <Notice tone="bad" title="RSVPs are closed">
        <p>The finale RSVP isn&apos;t accepting responses now. If your team still needs to confirm, write to the organisers with your team number straight away.</p>
      </Notice>
    );

  if (!team.payment)
    return (
      <Notice title="Payment details are on their way">
        <p>We&apos;re still setting up the payment details for the {trackTitle(team.track)} track. Check back in a little while; your team is found and nothing is lost.</p>
      </Notice>
    );

  return (
    <div className="grid gap-8">
      {rsvp.status === "rejected" && (
        <Notice tone="bad" title="Your RSVP needs a fix">
          <p>
            The organisers sent it back{rsvp.reviewNote ? ":" : "."} {rsvp.reviewNote && <strong>“{rsvp.reviewNote}”</strong>}
          </p>
          <p>Correct the details below and send it again.</p>
        </Notice>
      )}
      {team.closesAt && <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">RSVPs close {ist(team.closesAt)} IST</p>}
      {form}
    </div>
  );
}
