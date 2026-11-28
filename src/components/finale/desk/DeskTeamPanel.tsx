"use client";

import { useState } from "react";
import { ArrowSquareOut, Check, Copy, Warning, X } from "@phosphor-icons/react";
import { RSVP_LABEL, TEAM_STATUSES, formatInr, trackHue, trackTitle, type TeamStatus } from "@/content/finale";
import type { DeskTeam } from "@/lib/finale/views";
import { RsvpBadge, deskButton, when } from "./ui";

// One team on the desk: who they are, who's coming, the payment proof, and the decision.

type Act = (action: string, extra?: { note?: string; status?: TeamStatus }) => Promise<boolean>;

export default function DeskTeamPanel({ team, duplicateOf, act, busy, onClose }: { team: DeskTeam; duplicateOf: string[]; act: Act; busy: boolean; onClose: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [shotState, setShotState] = useState<"loading" | "ready" | "error">("loading");
  const [copied, setCopied] = useState(false);
  const { rsvp } = team;
  const pay = rsvp.payment;
  const submitted = rsvp.status !== "not_started" && Boolean(pay);
  const short = pay ? pay.amountPaid < rsvp.amountDue : false;
  const shotUrl = `/api/finale/desk/teams/${team.id}/screenshot?v=${encodeURIComponent(rsvp.submittedAt ?? "")}`;

  const reject = async () => {
    if (await act("reject", { note: reason })) {
      setRejecting(false);
      setReason("");
    }
  };

  return (
    <article className="border-2 border-ink bg-bg" aria-labelledby="desk-team-title">
      <header className="flex items-start justify-between gap-4 border-b-2 border-ink p-5" style={{ boxShadow: `inset 6px 0 0 ${trackHue(team.track)}` }}>
        <div className="min-w-0 pl-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
            {team.code} · {team.track} {trackTitle(team.track)}
          </p>
          <h2 id="desk-team-title" className="display-wide mt-1 break-words text-2xl uppercase leading-[1.05]">
            {team.teamName}
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <RsvpBadge status={rsvp.status} />
            {rsvp.submissions > 1 && <span className="font-mono text-[11px] text-muted">sent {rsvp.submissions}×</span>}
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close team" className="grid size-9 shrink-0 place-items-center border-2 border-ink hover:bg-accent">
          <X size={16} weight="bold" />
        </button>
      </header>

      <div className="grid gap-6 p-5">
        <label className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="font-mono text-[11px] uppercase tracking-[0.14em]">Team status</span>
          <select
            value={team.status}
            disabled={busy}
            onChange={(e) => {
              const status = e.target.value as TeamStatus;
              if (status === "Withdrawn" && !confirm(`Mark ${team.code} ${team.teamName} as withdrawn? Their RSVP can't be approved after this.`)) return;
              act("set-status", { status });
            }}
            className="border-2 border-ink bg-bg px-3 py-1.5 font-semibold outline-none focus:shadow-[3px_3px_0_var(--trace)]"
          >
            {TEAM_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>

        {/* crew */}
        <section>
          <h3 className="flex items-baseline justify-between border-b border-ink pb-2 font-bold uppercase tracking-[-0.01em]">
            Crew <span className="font-mono text-[11px] font-normal text-muted">{submitted ? `${team.attendees}/${team.members.length} coming` : `${team.members.length} members`}</span>
          </h3>
          <ul className="divide-y divide-line">
            {team.members.map((m) => (
              <li key={m.email} className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 py-2.5 text-sm">
                <span
                  className={`mt-0.5 font-mono text-[11px] font-bold uppercase ${m.attending ? "text-[#2f7a4a]" : m.attending === false ? "text-[#b42318]" : "text-muted"}`}
                  title={m.attending ? "Attending" : m.attending === false ? "Not attending" : "No answer"}
                >
                  {m.attending ? "In" : m.attending === false ? "Out" : "··"}
                </span>
                <div className="min-w-0">
                  <p className="font-semibold">
                    {m.name} {m.role === "Lead" && <span className="ml-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Lead</span>}
                  </p>
                  <p className="flex flex-wrap gap-x-3 text-xs text-muted">
                    <a href={`tel:+91${m.phone}`} className="font-mono hover:text-ink">
                      {m.phone || "no phone"}
                    </a>
                    <a href={`mailto:${m.email}`} className="truncate hover:text-ink">
                      {m.email}
                    </a>
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* payment */}
        <section>
          <h3 className="border-b border-ink pb-2 font-bold uppercase tracking-[-0.01em]">Payment</h3>
          {!pay || !submitted ? (
            <p className="py-4 text-sm text-muted">No RSVP yet. Due: {formatInr(rsvp.amountDue)}.</p>
          ) : (
            <>
              {(duplicateOf.length > 0 || short) && (
                <div className="mt-3 grid gap-1 border-2 border-[#b42318] bg-[#b42318]/10 px-3 py-2 text-sm">
                  {duplicateOf.length > 0 && (
                    <p className="flex gap-2">
                      <Warning size={16} weight="bold" className="mt-0.5 shrink-0" /> Same transaction ID as {duplicateOf.join(", ")}.
                    </p>
                  )}
                  {short && (
                    <p className="flex gap-2">
                      <Warning size={16} weight="bold" className="mt-0.5 shrink-0" /> Paid {formatInr(pay.amountPaid)}, due {formatInr(rsvp.amountDue)}.
                    </p>
                  )}
                </div>
              )}
              <dl className="mt-2 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                <dt className="text-muted">Transaction ID</dt>
                <dd className="flex items-center gap-2">
                  <span className="break-all font-mono font-semibold">{pay.transactionId}</span>
                  <button
                    type="button"
                    aria-label="Copy transaction ID"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(pay.transactionId);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1400);
                      } catch {
                        /* visible to copy by hand */
                      }
                    }}
                    className="text-muted hover:text-ink"
                  >
                    {copied ? <Check size={14} weight="bold" /> : <Copy size={14} />}
                  </button>
                </dd>
                <dt className="text-muted">Amount</dt>
                <dd className="font-mono">
                  {formatInr(pay.amountPaid)} <span className="text-muted">/ due {formatInr(rsvp.amountDue)}</span>
                </dd>
                <dt className="text-muted">Paid by</dt>
                <dd>{pay.payerName}</dd>
                {pay.payerUpi && (
                  <>
                    <dt className="text-muted">Payer UPI</dt>
                    <dd className="break-all font-mono">{pay.payerUpi}</dd>
                  </>
                )}
                <dt className="text-muted">Paid at</dt>
                <dd>{when(pay.paidAt)}</dd>
                <dt className="text-muted">Sent at</dt>
                <dd>{rsvp.submittedAt ? when(rsvp.submittedAt) : "—"}</dd>
                {rsvp.note && (
                  <>
                    <dt className="text-muted">Note</dt>
                    <dd className="whitespace-pre-wrap">{rsvp.note}</dd>
                  </>
                )}
              </dl>

              <div className="mt-4">
                <a href={shotUrl} target="_blank" rel="noopener" className="group relative block border-2 border-ink bg-panel" aria-label="Open the payment screenshot full size">
                  {shotState !== "ready" && (
                    <span className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted">
                      {shotState === "loading" ? "Loading screenshot…" : "The screenshot didn't load. Check the Drive connection under Setup."}
                    </span>
                  )}
                  {/* eslint-disable-next-line @next/next/no-img-element -- streamed from private Drive through a signed-in route */}
                  <img
                    key={shotUrl}
                    src={shotUrl}
                    alt={`Payment screenshot from ${team.teamName}`}
                    onLoad={() => setShotState("ready")}
                    onError={() => setShotState("error")}
                    className={`mx-auto max-h-[440px] w-auto ${shotState === "ready" ? "" : "invisible h-48"}`}
                  />
                  <span className="absolute right-2 top-2 hidden items-center gap-1 border border-ink bg-bg px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] group-hover:inline-flex">
                    Full size <ArrowSquareOut size={12} />
                  </span>
                </a>
                {pay.screenshot.driveLink && (
                  <a href={pay.screenshot.driveLink} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.12em] text-muted hover:text-ink">
                    Open in Drive <ArrowSquareOut size={12} />
                  </a>
                )}
              </div>
            </>
          )}
        </section>

        {/* decision */}
        {submitted && (
          <section className="grid gap-4 border-2 border-ink bg-panel p-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em]">1. Payment check</p>
              <p className="mt-1 text-xs text-muted">Match the transaction ID and amount against the account statement.</p>
              <div className="mt-2 grid grid-cols-3 border-2 border-ink" role="group" aria-label="Payment check">
                {(
                  [
                    ["verify-payment", "verified", "Received"],
                    ["flag-payment", "mismatch", "Not found"],
                    ["clear-payment-check", "unchecked", "Unchecked"],
                  ] as const
                ).map(([action, value, label], i) => (
                  <button
                    key={value}
                    type="button"
                    disabled={busy}
                    aria-pressed={rsvp.paymentCheck === value}
                    onClick={() => rsvp.paymentCheck !== value && act(action)}
                    className={`px-2 py-2 text-xs font-bold uppercase tracking-[0.06em] transition-colors disabled:opacity-60 ${i ? "border-l-2 border-ink" : ""} ${
                      rsvp.paymentCheck === value ? (value === "verified" ? "bg-[#b6d8c0]" : value === "mismatch" ? "bg-[#f4c4bb]" : "bg-ink text-bg") : "bg-bg hover:bg-accent/30"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {rsvp.paymentCheckedBy && <p className="mt-1.5 text-xs text-muted">Last set by {rsvp.paymentCheckedBy}, {rsvp.paymentCheckedAt ? when(rsvp.paymentCheckedAt) : ""}</p>}
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-[0.14em]">2. Decision</p>
              {rsvp.status === "approved" || rsvp.status === "rejected" ? (
                <div className="mt-2 grid gap-2 text-sm">
                  <p>
                    {RSVP_LABEL[rsvp.status]} by <strong>{rsvp.reviewedBy ?? "—"}</strong>
                    {rsvp.reviewedAt && <>, {when(rsvp.reviewedAt)}</>}
                  </p>
                  {rsvp.reviewNote && <p className="border-l-2 border-ink pl-3 text-muted">“{rsvp.reviewNote}”</p>}
                  <button type="button" disabled={busy} onClick={() => act("reopen")} className={`${deskButton} w-fit`}>
                    Reopen for review
                  </button>
                </div>
              ) : rejecting ? (
                <div className="mt-2 grid gap-2">
                  <label htmlFor="desk-reason" className="text-xs text-muted">
                    Reason. The team sees this word for word on their RSVP page.
                  </label>
                  <textarea
                    id="desk-reason"
                    autoFocus
                    rows={3}
                    value={reason}
                    maxLength={500}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="We couldn't find this transaction ID in our account. Check it and upload the screenshot again."
                    className="border-2 border-ink bg-bg px-3 py-2 text-sm outline-none focus:shadow-[3px_3px_0_var(--trace)]"
                  />
                  <div className="flex gap-2">
                    <button type="button" disabled={busy || reason.trim().length < 5} onClick={reject} className={`${deskButton} bg-[#b42318] text-white hover:bg-[#8f1b12] hover:text-white`}>
                      Send back to team
                    </button>
                    <button type="button" onClick={() => setRejecting(false)} className={deskButton}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy || rsvp.paymentCheck !== "verified" || team.status !== "Shortlisted"}
                    onClick={() => act("approve")}
                    title={rsvp.paymentCheck !== "verified" ? "Mark the payment as received first" : undefined}
                    className={`${deskButton} bg-ink text-bg shadow-[3px_3px_0_var(--accent)] hover:bg-accent hover:text-ink`}
                  >
                    Approve RSVP
                  </button>
                  <button type="button" disabled={busy} onClick={() => setRejecting(true)} className={deskButton}>
                    Reject…
                  </button>
                  {rsvp.paymentCheck !== "verified" && <p className="w-full text-xs text-muted">Approving unlocks once the payment is marked received.</p>}
                </div>
              )}
            </div>
          </section>
        )}

        {/* log */}
        <details className="group">
          <summary className="cursor-pointer font-mono text-[11px] uppercase tracking-[0.14em] text-muted hover:text-ink">History ({team.history.length})</summary>
          <ol className="mt-3 grid gap-2 border-l-2 border-line pl-4 text-xs">
            {team.history.map((h, i) => (
              <li key={i}>
                <span className="font-semibold">{h.action}</span> <span className="text-muted">· {h.by ?? "—"} · {when(h.at)}</span>
                {h.note && <p className="break-words text-muted">{h.note}</p>}
              </li>
            ))}
          </ol>
        </details>
      </div>
    </article>
  );
}
