"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowClockwise, DownloadSimple, SignOut, Warning } from "@phosphor-icons/react";
import { RSVP_LABEL, TRACK_CODES, formatInr, trackHue, trackTitle, type RsvpStatus, type TeamStatus } from "@/content/finale";
import type { DeskStats, DeskTeam } from "@/lib/finale/views";
import DeskTeamPanel from "./DeskTeamPanel";
import DeskTools, { type DeskSettings } from "./DeskTools";
import { RsvpBadge, deskButton } from "./ui";

// The organisers' finale desk: sign in, watch the numbers, review each team's RSVP and payment.

type Session = { kind: "loading" } | { kind: "out"; configured: boolean } | { kind: "in"; name: string; setup: string[] };
type Filter = "all" | RsvpStatus | "waitlisted" | "withdrawn" | "flagged";
type Flash = { text: string; error?: boolean } | null;

async function call<T>(url: string, init?: RequestInit): Promise<T & { success: boolean; error?: string; signedOut?: boolean }> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json", ...init?.headers } });
    return await res.json();
  } catch {
    return { success: false, error: "Network error. Check your connection." } as T & { success: false; error: string };
  }
}

export default function Desk() {
  const [session, setSession] = useState<Session>({ kind: "loading" });
  const [teams, setTeams] = useState<DeskTeam[]>([]);
  const [stats, setStats] = useState<DeskStats | null>(null);
  const [settings, setSettings] = useState<DeskSettings | null>(null);
  const [loading, setLoading] = useState(false);
  const [flash, setFlash] = useState<Flash>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [track, setTrack] = useState("all");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const signedOut = useCallback((configured = true) => {
    setSession({ kind: "out", configured });
    setTeams([]);
    setStats(null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    const json = await call<{ teams: DeskTeam[]; stats: DeskStats; settings: DeskSettings }>("/api/finale/desk/teams");
    setLoading(false);
    if (json.signedOut) return signedOut();
    if (!json.success) return setFlash({ text: json.error ?? "Couldn't load the teams.", error: true });
    setTeams(json.teams);
    setStats(json.stats);
    setSettings(json.settings);
  }, [signedOut]);

  const checkSession = useCallback(
    () =>
      call<{ user: { name: string } | null; configured: boolean; setup?: string[] }>("/api/finale/desk/session").then((json) => {
        if (json.success && json.user) {
          setSession({ kind: "in", name: json.user.name, setup: json.setup ?? [] });
          load();
        } else signedOut(json.configured ?? true);
      }),
    [load, signedOut],
  );

  useEffect(() => {
    void checkSession();
  }, [checkSession]);

  // the same transaction ID on two teams is the clearest sign of a faked screenshot
  const duplicates = useMemo(() => {
    const byTxn = new Map<string, string[]>();
    for (const t of teams) {
      const txn = t.rsvp.payment?.transactionId;
      if (txn && t.rsvp.status !== "not_started") byTxn.set(txn, [...(byTxn.get(txn) ?? []), t.code]);
    }
    return byTxn;
  }, [teams]);
  const flagged = (t: DeskTeam) =>
    t.rsvp.status !== "not_started" &&
    Boolean(t.rsvp.payment) &&
    ((duplicates.get(t.rsvp.payment!.transactionId)?.length ?? 0) > 1 || t.rsvp.payment!.amountPaid < t.rsvp.amountDue || t.rsvp.paymentCheck === "mismatch");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return teams.filter((t) => {
      if (track !== "all" && t.track !== track) return false;
      if (filter === "waitlisted" && t.status !== "Waitlisted") return false;
      if (filter === "withdrawn" && t.status !== "Withdrawn") return false;
      if (filter === "flagged" && !flagged(t)) return false;
      if (!["all", "waitlisted", "withdrawn", "flagged"].includes(filter) && (t.status !== "Shortlisted" || t.rsvp.status !== filter)) return false;
      if (!q) return true;
      return [t.code, t.teamName, t.rsvp.payment?.transactionId ?? "", ...t.members.flatMap((m) => [m.name, m.email, m.phone])].some((v) => v.toLowerCase().includes(q));
    });
    // flagged() reads `duplicates`, which is derived from `teams`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teams, query, filter, track, duplicates]);

  const current = teams.find((t) => t.id === selected) ?? null;

  async function act(action: string, extra: { note?: string; status?: TeamStatus } = {}) {
    if (!current) return false;
    setBusy(true);
    const json = await call<{ team: DeskTeam }>(`/api/finale/desk/teams/${current.id}`, { method: "PATCH", body: JSON.stringify({ action, ...extra }) });
    setBusy(false);
    if (json.signedOut) {
      signedOut();
      return false;
    }
    if (!json.success) {
      setFlash({ text: json.error ?? "That didn't save.", error: true });
      return false;
    }
    setTeams((list) => list.map((t) => (t.id === json.team.id ? json.team : t)));
    setFlash({ text: `${json.team.code} ${json.team.teamName}: ${action === "set-status" ? json.team.status : RSVP_LABEL[json.team.rsvp.status].toLowerCase()}.` });
    load();
    return true;
  }

  async function signOut() {
    await call("/api/finale/desk/session", { method: "DELETE" });
    signedOut();
  }

  if (session.kind === "loading") return <p className="py-24 text-center text-sm text-muted">Opening the desk…</p>;
  if (session.kind === "out") return <SignIn configured={session.configured} onIn={checkSession} />;

  const counts: Record<Filter, number> = {
    all: teams.length,
    not_started: stats?.remaining ?? 0,
    submitted: stats?.pending ?? 0,
    approved: stats?.approved ?? 0,
    rejected: stats?.rejected ?? 0,
    flagged: teams.filter(flagged).length,
    waitlisted: stats?.waitlisted ?? 0,
    withdrawn: stats?.withdrawn ?? 0,
  };
  const FILTERS: [Filter, string][] = [
    ["all", "All"],
    ["submitted", "Pending"],
    ["flagged", "Flagged"],
    ["approved", "Approved"],
    ["rejected", "Rejected"],
    ["not_started", "Not submitted"],
    ["waitlisted", "Waitlist"],
    ["withdrawn", "Withdrawn"],
  ];

  return (
    <div className="grid gap-10">
      <header className="flex flex-col justify-between gap-6 border-b-2 border-ink pb-8 md:flex-row md:items-end">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-trace">Organisers only / signed in as {session.name}</p>
          <h1 className="display-wide mt-3 text-[clamp(36px,6vw,72px)] uppercase leading-[0.9]">
            Finale desk<span className="text-accent">.</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={load} disabled={loading} className={deskButton}>
            <ArrowClockwise size={14} weight="bold" className={loading ? "motion-safe:animate-spin" : ""} /> Refresh
          </button>
          <a href="/api/finale/desk/export" className={deskButton}>
            <DownloadSimple size={14} weight="bold" /> Export CSV
          </a>
          <button type="button" onClick={signOut} className={deskButton}>
            <SignOut size={14} weight="bold" /> Sign out
          </button>
        </div>
      </header>

      {session.setup.length > 0 && (
        <div className="border-2 border-ink bg-[#eabf48]/25 p-4 text-sm shadow-[4px_4px_0_#eabf48]">
          <p className="flex items-center gap-2 font-bold uppercase tracking-[-0.01em]">
            <Warning size={16} weight="bold" /> Setup still needed
          </p>
          <ul className="mt-2 grid list-disc gap-1 pl-5">
            {session.setup.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      )}

      {flash && (
        <div role={flash.error ? "alert" : "status"} className={`flex items-center justify-between gap-4 border-2 px-4 py-3 text-sm font-semibold ${flash.error ? "border-[#b42318] bg-[#b42318]/10" : "border-ink bg-[#b6d8c0]/40"}`}>
          <span>{flash.text}</span>
          <button type="button" onClick={() => setFlash(null)} className="font-mono text-[11px] uppercase tracking-[0.12em] hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {stats && <Numbers stats={stats} onPick={(f) => setFilter(f)} />}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_460px]">
        <div className="min-w-0">
          <div className="grid gap-3 border-y-2 border-ink py-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="flex-1">
                <span className="sr-only">Search teams</span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Team, number, member, email, phone or transaction ID"
                  className="w-full border-2 border-ink bg-bg px-3 py-2 text-sm outline-none focus:shadow-[3px_3px_0_var(--trace)]"
                />
              </label>
              <select value={track} onChange={(e) => setTrack(e.target.value)} aria-label="Track" className="border-2 border-ink bg-bg px-3 py-2 text-sm font-semibold outline-none">
                <option value="all">All tracks</option>
                {TRACK_CODES.map((t) => (
                  <option key={t} value={t}>
                    {t} {trackTitle(t)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]" role="group" aria-label="Filter by RSVP">
              {FILTERS.map(([f, label]) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={`shrink-0 border-2 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.06em] transition-colors ${filter === f ? "border-ink bg-ink text-bg" : "border-line hover:border-ink"}`}
                >
                  {label} <span className={filter === f ? "text-accent" : "text-muted"}>{counts[f]}</span>
                </button>
              ))}
            </div>
          </div>

          {teams.length === 0 && !loading ? (
            <div className="mt-6 border-2 border-dashed border-ink p-8 text-center">
              <p className="font-semibold">No teams yet.</p>
              <p className="mt-1 text-sm text-muted">Import the shortlist sheet under Tools below to load every team.</p>
            </div>
          ) : visible.length === 0 ? (
            <p className="py-12 text-center text-sm text-muted">No team matches these filters.</p>
          ) : (
            <ul className="divide-y divide-line lg:max-h-[calc(100svh-9rem)] lg:overflow-y-auto lg:pr-1">
              {visible.map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(t.id)}
                    aria-current={selected === t.id ? "true" : undefined}
                    className={`grid w-full grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-panel ${selected === t.id ? "bg-panel shadow-[inset_4px_0_0_var(--accent)]" : ""}`}
                  >
                    <span className="font-mono text-xs font-bold text-trace">{t.code}</span>
                    <span className="min-w-0">
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: trackHue(t.track) }} />
                        <span className={`truncate font-bold tracking-[-0.01em] ${t.status === "Withdrawn" ? "text-muted line-through" : ""}`}>{t.teamName}</span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {t.members[0]?.name} · {t.rsvp.status === "not_started" ? `${t.members.length} members` : `${t.attendees}/${t.members.length} coming · ${formatInr(t.rsvp.payment?.amountPaid ?? 0)}`}
                        {t.status !== "Shortlisted" && ` · ${t.status}`}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      {flagged(t) && <Warning size={15} weight="bold" className="text-[#b42318]" aria-label="Flagged" />}
                      {t.rsvp.paymentCheck === "verified" && t.rsvp.status === "submitted" && (
                        <span className="font-mono text-[10px] uppercase text-[#2f7a4a]" title="Payment received">
                          ₹ ok
                        </span>
                      )}
                      <RsvpBadge status={t.rsvp.status} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* the open team: beside the list on wide screens, over it on phones */}
        <div className={current ? "fixed inset-0 z-[60] overflow-y-auto bg-[#0c0b0a]/40 p-3 sm:p-6 lg:static lg:z-auto lg:bg-transparent lg:p-0 lg:sticky lg:top-24" : "hidden lg:block lg:sticky lg:top-24"}>
          {current ? (
            <div className="mx-auto max-w-[560px] lg:max-w-none">
              <DeskTeamPanel
                key={`${current.id}-${current.rsvp.submittedAt ?? ""}`}
                team={current}
                duplicateOf={(duplicates.get(current.rsvp.payment?.transactionId ?? "") ?? []).filter((c) => c !== current.code)}
                act={act}
                busy={busy}
                onClose={() => setSelected(null)}
              />
            </div>
          ) : (
            <div className="border-2 border-dashed border-line p-8 text-center text-sm text-muted">Pick a team to see its RSVP, payment and screenshot.</div>
          )}
        </div>
      </div>

      {settings && <DeskTools settings={settings} onSettings={setSettings} onImported={load} onFlash={setFlash} onSignedOut={() => signedOut()} />}
    </div>
  );
}

function Numbers({ stats, onPick }: { stats: DeskStats; onPick: (f: Filter) => void }) {
  const tiles: { label: string; value: number; filter: Filter; strong?: boolean }[] = [
    { label: "Shortlisted", value: stats.shortlisted, filter: "all" },
    { label: "Submissions", value: stats.submissions, filter: "all" },
    { label: "Pending verification", value: stats.pending, filter: "submitted", strong: stats.pending > 0 },
    { label: "Approved", value: stats.approved, filter: "approved" },
    { label: "Rejected", value: stats.rejected, filter: "rejected" },
    { label: "Not submitted", value: stats.remaining, filter: "not_started" },
  ];
  return (
    <section aria-label="RSVP numbers" className="grid gap-6">
      {/* the 2px gaps over an ink background draw the grid lines at every breakpoint */}
      <div className="grid grid-cols-2 gap-[2px] border-2 border-ink bg-ink sm:grid-cols-3 lg:grid-cols-6">
        {tiles.map((t) => (
          <button key={t.label} type="button" onClick={() => onPick(t.filter)} className={`p-4 text-left transition-colors hover:bg-panel ${t.strong ? "bg-[#f6e3ad]" : "bg-bg"}`}>
            <span className="display-wide block text-4xl leading-none">{String(t.value).padStart(2, "0")}</span>
            <span className="mt-2 block font-mono text-[10px] uppercase tracking-[0.14em] text-muted">{t.label}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <ul className="grid gap-3">
          {stats.byTrack.map((t) => (
            <li key={t.track} className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span className="truncate font-semibold">{trackTitle(t.track)}</span>
              <span className="flex h-3 overflow-hidden border border-ink bg-bg" aria-hidden="true">
                <span style={{ width: `${t.total ? (t.approved / t.total) * 100 : 0}%`, background: trackHue(t.track) }} />
                <span style={{ width: `${t.total ? (t.pending / t.total) * 100 : 0}%`, background: `repeating-linear-gradient(45deg, ${trackHue(t.track)} 0 3px, transparent 3px 6px)` }} />
              </span>
              <span className="font-mono text-xs text-muted">
                {t.approved}/{t.total} in · {t.pending} pending
              </span>
            </li>
          ))}
        </ul>
        <dl className="grid grid-cols-3 gap-6 border-l-0 font-mono text-xs md:border-l-2 md:border-ink md:pl-6">
          <div>
            <dt className="uppercase tracking-[0.12em] text-muted">People confirmed</dt>
            <dd className="display-wide mt-1 text-2xl">{stats.attendees}</dd>
          </div>
          <div>
            <dt className="uppercase tracking-[0.12em] text-muted">Collected</dt>
            <dd className="display-wide mt-1 text-2xl">{formatInr(stats.collected)}</dd>
          </div>
          <div>
            <dt className="uppercase tracking-[0.12em] text-muted">Waitlist</dt>
            <dd className="display-wide mt-1 text-2xl">{stats.waitlisted}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}

function SignIn({ configured, onIn }: { configured: boolean; onIn: () => void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    const json = await call("/api/finale/desk/session", { method: "POST", body: JSON.stringify({ name, password }) });
    setSending(false);
    if (json.success) {
      setPassword("");
      onIn();
    } else setError(json.error ?? "Sign-in failed.");
  }

  return (
    <div className="mx-auto max-w-md border-2 border-ink bg-bg p-8 shadow-[8px_8px_0_var(--accent)]">
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-trace">Organisers only</p>
      <h1 className="display-wide mt-3 text-4xl uppercase leading-[0.95]">
        Finale desk<span className="text-accent">.</span>
      </h1>
      {!configured ? (
        <p className="mt-4 text-sm text-muted">The desk isn&apos;t set up: FINALE_ADMIN_PASSWORD and FINALE_SECRET need to be set on the server.</p>
      ) : (
        <form onSubmit={submit} className="mt-6 grid gap-4">
          <label className="grid gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Your name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required placeholder="Shown on every decision you make" className="border-2 border-ink bg-bg px-3.5 py-3 outline-none focus:shadow-[4px_4px_0_var(--trace)]" />
          </label>
          <label className="grid gap-2">
            <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required className="border-2 border-ink bg-bg px-3.5 py-3 font-mono outline-none focus:shadow-[4px_4px_0_var(--trace)]" />
          </label>
          {error && (
            <p role="alert" className="border-2 border-[#b42318] bg-[#b42318]/10 px-3 py-2 text-sm">
              {error}
            </p>
          )}
          <button type="submit" disabled={sending} className="mt-2 border-2 border-ink bg-ink px-5 py-3.5 font-mono text-sm font-bold uppercase tracking-[0.12em] text-bg shadow-[4px_4px_0_var(--accent)] hover:bg-accent hover:text-ink disabled:opacity-60">
            {sending ? "Signing in…" : "Sign in"}
          </button>
          <p className="text-xs text-muted">Sessions last 12 hours on this browser.</p>
        </form>
      )}
    </div>
  );
}
