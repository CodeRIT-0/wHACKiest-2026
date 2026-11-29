// Offline finale RSVP rules, shared by the public RSVP page (src/components/finale), its API
// (src/app/api/finale) and the organisers' desk. The browser checks these for instant feedback;
// the API checks them again and is the one that enforces them.

import { TRACKS } from "@/components/sections/tracks/track-data";
import { normaliseEmail, normalisePhone } from "@/lib/finale/roster";

/** the shortlist sheet names tracks T-1…T-4, in the same order as the Tracks section */
export const TRACK_CODES = ["T-1", "T-2", "T-3", "T-4"] as const;
export type TrackCode = (typeof TRACK_CODES)[number];

export const trackFor = (code: string) => {
  const i = TRACK_CODES.indexOf(code as TrackCode);
  return i === -1 ? undefined : TRACKS[i];
};
export const trackTitle = (code: string) => trackFor(code)?.title ?? code;
export const trackHue = (code: string) => trackFor(code)?.hue ?? "var(--accent)";

/** false takes the team-facing RSVP page (/rsvp-offline-finale) and its public APIs offline;
 *  the desk keeps working. Flip back to true to reopen it. */
export const RSVP_PAGE_ENABLED = false;

export const FINALE_DATES = "01–02 December 2026";
export const FINALE_VENUE = "Ramaiah Institute of Technology, Bengaluru";

/** a team can't come to the finale with fewer people than this */
export const MIN_ATTENDEES = 2;

/** Vercel caps a request body at 4.5 MB; bigger screenshots are shrunk in the browser first */
export const MAX_SCREENSHOT_MB = 4;
export const SCREENSHOT_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export type TeamStatus = "Shortlisted" | "Waitlisted" | "Withdrawn";
export const TEAM_STATUSES: TeamStatus[] = ["Shortlisted", "Waitlisted", "Withdrawn"];

/** not_started → submitted → approved, or rejected (the team can then submit again) */
export type RsvpStatus = "not_started" | "submitted" | "approved" | "rejected";
export const RSVP_STATUSES: RsvpStatus[] = ["not_started", "submitted", "approved", "rejected"];
export type PaymentCheck = "unchecked" | "verified" | "mismatch";

export const RSVP_LABEL: Record<RsvpStatus, string> = {
  not_started: "Not submitted",
  submitted: "Pending verification",
  approved: "Approved",
  rejected: "Rejected",
};

// ---------- normalising what people type ----------

// (the phone and email ones live with the sheet reader, which the command-line importer runs too)
export { normaliseEmail, normalisePhone };
/** UPI reference numbers (UTR) and bank transaction IDs: letters and digits, no spaces */
export const normaliseTxn = (value: string) => value.toUpperCase().replace(/[\s-]+/g, "");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^\d{10}$/;
const TXN = /^[A-Z0-9]{6,35}$/;
const UPI = /^[\w.-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/;

/** what a leader types to prove it's their team: an email or a phone number */
export function parseIdentifier(value: string): { kind: "email"; value: string } | { kind: "phone"; value: string } | null {
  const v = value.trim();
  if (EMAIL.test(v)) return { kind: "email", value: normaliseEmail(v) };
  const phone = normalisePhone(v);
  if (PHONE.test(phone)) return { kind: "phone", value: phone };
  return null;
}

// ---------- the RSVP form ----------

export type RsvpDraft = {
  /** member ids (their position in the roster) confirmed for the finale */
  attending: string[];
  transactionId: string;
  payerName: string;
  payerUpi: string;
  amountPaid: string;
  /** local date and time from <input type="datetime-local">, read as IST */
  paidAt: string;
  note: string;
  agreed: boolean;
};

export type FieldErrors = Partial<Record<string, string>>;

function prune(errors: FieldErrors) {
  for (const key of Object.keys(errors)) if (!errors[key]) delete errors[key];
  return errors;
}

/** "2026-11-28T14:30" in IST → a Date, or null */
export function parseIstDateTime(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const date = new Date(`${value}:00+05:30`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** payments made before this are from another event, or a typo */
const EARLIEST_PAYMENT = new Date("2026-11-01T00:00:00+05:30").getTime();

export function validateRsvp(draft: RsvpDraft, { rosterSize, amountDue, now = Date.now() }: { rosterSize: number; amountDue: number; now?: number }): FieldErrors {
  const needed = Math.min(MIN_ATTENDEES, rosterSize);
  const txn = normaliseTxn(draft.transactionId);
  const amount = Number(draft.amountPaid);
  const paidAt = parseIstDateTime(draft.paidAt);
  const payer = draft.payerName.trim();

  return prune({
    attending: draft.attending.length < needed ? `Confirm at least ${needed} people who will attend in person.` : undefined,
    transactionId: !txn
      ? "Enter the transaction ID or UPI reference number."
      : TXN.test(txn)
        ? undefined
        : "Transaction IDs are 6–35 letters and digits. Copy it from your payment app.",
    payerName: !payer ? "Enter the name on the paying account." : payer.length > 80 ? "Keep the name under 80 characters." : undefined,
    payerUpi: draft.payerUpi.trim() && !UPI.test(draft.payerUpi.trim()) && !PHONE.test(normalisePhone(draft.payerUpi)) ? "Enter a UPI ID like name@okbank, or a 10-digit number." : undefined,
    amountPaid: !draft.amountPaid.trim()
      ? "Enter the amount you paid."
      : !Number.isFinite(amount) || amount <= 0 || amount > 1_00_000
        ? "Enter the amount in rupees, like 500."
        : amountDue > 0 && amount < amountDue
          ? `The fee is ₹${amountDue.toLocaleString("en-IN")}. Pay the balance before submitting.`
          : undefined,
    paidAt: !paidAt
      ? "Enter when you paid."
      : paidAt.getTime() > now + 10 * 60 * 1000
        ? "That's in the future. Check the date and time."
        : paidAt.getTime() < EARLIEST_PAYMENT
          ? "That's before RSVPs opened. Check the date."
          : undefined,
    note: draft.note.length > 500 ? "Keep the note under 500 characters." : undefined,
    agreed: draft.agreed ? undefined : "Tick this to confirm.",
  });
}

export function checkScreenshot(file: { type: string; size: number } | null) {
  if (!file) return "Upload a screenshot of the payment.";
  if (!(SCREENSHOT_TYPES as readonly string[]).includes(file.type)) return "Upload a PNG, JPG or WebP image.";
  if (file.size > MAX_SCREENSHOT_MB * 1024 * 1024) return `Keep the screenshot under ${MAX_SCREENSHOT_MB} MB.`;
}

/** what a team owes: a flat fee, or a fee per person attending */
export const amountDue = (fee: { amount: number; perMember: boolean }, attendees: number) => (fee.perMember ? fee.amount * Math.max(attendees, 1) : fee.amount);

export const formatInr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

// ---------- what the RSVP API sends the browser ----------

export type PublicMember = { id: string; name: string; role: "Lead" | "Member"; attending: boolean | null };

export type PaymentInfo = {
  payee: string;
  upiId?: string;
  /** an image the organisers uploaded, or a generated UPI QR (data URL) */
  qr?: string;
  /** upi://pay… link that opens a UPI app on phones */
  upiLink?: string;
  fee: { amount: number; perMember: boolean };
};

export type TeamView = {
  code: string;
  teamName: string;
  track: string;
  status: TeamStatus;
  members: PublicMember[];
  rsvp: {
    status: RsvpStatus;
    submittedAt?: string;
    reviewNote?: string;
    payment?: { transactionId: string; amountPaid: number; payerName: string; paidAt: string };
  };
  /** null while the organisers haven't configured payment for this track */
  payment: PaymentInfo | null;
  open: boolean;
  closesAt?: string;
};

export type SearchHit = { id: string; code: string; teamName: string; track: string; leader: string; size: number; hint: string };
