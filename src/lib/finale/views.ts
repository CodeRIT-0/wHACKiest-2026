import { TRACK_CODES, amountDue, type SearchHit, type TeamView } from "@/content/finale";
import type { IFinaleTeam } from "@/models/FinaleTeam";
import { fee, isPastDeadline, paymentInfo, rsvpDeadline } from "./config";

// What each audience gets to see of a team. The public RSVP page never receives anyone's email
// or phone number: only names, and masked hints during the search.

type Lean = Pick<IFinaleTeam, "_id" | "code" | "status" | "track" | "teamName" | "members" | "rsvp" | "history" | "createdAt" | "updatedAt" | "statusOverride">;

export const leaderOf = (team: Pick<Lean, "members">) => team.members.find((m) => m.role === "Lead") ?? team.members[0];

/** "k••••••i@gmail.com" */
export function maskEmail(email: string) {
  const [user, domain] = email.split("@");
  if (!domain) return "••••";
  return `${user[0]}${"•".repeat(Math.max(user.length - 2, 1))}${user.length > 1 ? user.at(-1) : ""}@${domain}`;
}

/** "•••••• 3244" */
export const maskPhone = (phone: string) => (phone.length >= 4 ? `•••••• ${phone.slice(-4)}` : "••••");

/** "Karan Sai S" → "Karan S." */
export function shortName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest.at(-1);
  return last ? `${first} ${last[0].toUpperCase()}.` : first;
}

export function toSearchHit(team: Pick<Lean, "_id" | "code" | "teamName" | "track" | "members">): SearchHit {
  const lead = leaderOf(team);
  return {
    id: String(team._id),
    code: team.code,
    teamName: team.teamName,
    track: team.track,
    leader: lead ? shortName(lead.name) : "",
    size: team.members.length,
    hint: lead ? [maskEmail(lead.email), lead.phone && maskPhone(lead.phone)].filter(Boolean).join(" · ") : "",
  };
}

/** `attendees` prices a per-person fee for a headcount the leader is still choosing */
export async function toTeamView(team: Lean, rsvpOpen: boolean, attendees?: number): Promise<TeamView> {
  const count = attendees ?? (team.members.filter((m) => m.attending).length || team.members.length);
  const { rsvp } = team;
  return {
    code: team.code,
    teamName: team.teamName,
    track: team.track,
    status: team.status,
    members: team.members.map((m, i) => ({ id: String(i), name: m.name, role: m.role, attending: m.attending ?? null })),
    rsvp: {
      status: rsvp.status,
      submittedAt: rsvp.submittedAt?.toISOString(),
      reviewNote: rsvp.status === "rejected" ? rsvp.reviewNote : undefined,
      payment: rsvp.payment
        ? { transactionId: rsvp.payment.transactionId, amountPaid: rsvp.payment.amountPaid, payerName: rsvp.payment.payerName, paidAt: rsvp.payment.paidAt.toISOString() }
        : undefined,
    },
    payment: await paymentInfo(team.track, team.code, count),
    open: rsvpOpen && !isPastDeadline() && team.status === "Shortlisted",
    closesAt: rsvpDeadline()?.toISOString(),
  };
}

/** the desk sees everything; screenshots are referenced by route, never by a public link */
export function toDeskTeam(team: Lean) {
  const attendees = team.members.filter((m) => m.attending).length;
  const due = team.rsvp.amountDue ?? amountDue(fee(), attendees || team.members.length);
  const payment = team.rsvp.payment;
  return {
    id: String(team._id),
    code: team.code,
    status: team.status,
    statusOverride: Boolean(team.statusOverride),
    track: team.track,
    teamName: team.teamName,
    members: team.members.map((m) => ({ name: m.name, role: m.role, email: m.email, phone: m.phone, attending: m.attending ?? null })),
    attendees,
    rsvp: {
      status: team.rsvp.status,
      submittedAt: team.rsvp.submittedAt?.toISOString(),
      submissions: team.rsvp.submissions ?? 0,
      amountDue: due,
      note: team.rsvp.note,
      paymentCheck: team.rsvp.paymentCheck ?? "unchecked",
      paymentCheckedAt: team.rsvp.paymentCheckedAt?.toISOString(),
      paymentCheckedBy: team.rsvp.paymentCheckedBy,
      reviewedAt: team.rsvp.reviewedAt?.toISOString(),
      reviewedBy: team.rsvp.reviewedBy,
      reviewNote: team.rsvp.reviewNote,
      payment: payment
        ? {
            transactionId: payment.transactionId,
            payerName: payment.payerName,
            payerUpi: payment.payerUpi,
            amountPaid: payment.amountPaid,
            paidAt: payment.paidAt.toISOString(),
            screenshot: { name: payment.screenshot.name, mimeType: payment.screenshot.mimeType, size: payment.screenshot.size, driveLink: payment.screenshot.webViewLink },
          }
        : undefined,
    },
    history: (team.history ?? []).map((h) => ({ at: h.at?.toISOString?.() ?? String(h.at), action: h.action, by: h.by, note: h.note })).reverse(),
    updatedAt: team.updatedAt?.toISOString(),
  };
}

export type DeskTeam = ReturnType<typeof toDeskTeam>;

/** the dashboard numbers; only shortlisted teams count toward RSVPs */
export function deskStats(teams: DeskTeam[]) {
  const shortlisted = teams.filter((t) => t.status === "Shortlisted");
  const count = (list: DeskTeam[], status: string) => list.filter((t) => t.rsvp.status === status).length;
  return {
    shortlisted: shortlisted.length,
    submissions: shortlisted.filter((t) => t.rsvp.status !== "not_started").length,
    pending: count(shortlisted, "submitted"),
    approved: count(shortlisted, "approved"),
    rejected: count(shortlisted, "rejected"),
    remaining: count(shortlisted, "not_started"),
    attendees: shortlisted.filter((t) => t.rsvp.status === "approved").reduce((sum, t) => sum + t.attendees, 0),
    collected: shortlisted.filter((t) => t.rsvp.status === "approved").reduce((sum, t) => sum + (t.rsvp.payment?.amountPaid ?? 0), 0),
    waitlisted: teams.filter((t) => t.status === "Waitlisted").length,
    withdrawn: teams.filter((t) => t.status === "Withdrawn").length,
    byTrack: TRACK_CODES.map((track) => {
      const list = shortlisted.filter((t) => t.track === track);
      return { track, total: list.length, approved: count(list, "approved"), pending: count(list, "submitted"), remaining: count(list, "not_started") };
    }),
  };
}

export type DeskStats = ReturnType<typeof deskStats>;
