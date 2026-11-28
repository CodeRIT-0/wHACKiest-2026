import QRCode from "qrcode";
import { TRACK_CODES, type PaymentInfo } from "@/content/finale";

// Everything the finale RSVP reads from the environment, in one place. Server only: secrets and
// payee details never reach the browser except through the API's own responses.
// Every variable is documented in docs/finale-rsvp.md.

/** values pasted into a hosting dashboard often arrive wrapped in quotes */
export const env = (name: string) => process.env[name]?.replace(/^["']|["']$/g, "").trim() || undefined;

export class ConfigError extends Error {}

export function finaleSecret() {
  const secret = env("FINALE_SECRET");
  if (!secret || secret.length < 32) throw new ConfigError("FINALE_SECRET must be set to a random string of at least 32 characters.");
  return secret;
}

export function fee() {
  const amount = Number(env("FINALE_FEE_AMOUNT") ?? 0);
  return { amount: Number.isFinite(amount) && amount > 0 ? Math.round(amount) : 0, perMember: env("FINALE_FEE_BASIS") === "member" };
}

/** after this moment RSVPs close on their own (the desk switch can close them earlier) */
export function rsvpDeadline() {
  const raw = env("FINALE_RSVP_DEADLINE");
  if (!raw) return undefined;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export const isPastDeadline = (now = Date.now()) => {
  const deadline = rsvpDeadline();
  return deadline ? now > deadline.getTime() : false;
};

type TrackPayee = { payee: string; upiId?: string; qrUrl?: string };

/** Each track's fee goes to one organiser's UPI account. Their QR cards live in
 *  public/assets/finale; the UPI IDs are the ones printed on those cards. */
const TRACK_PAYEES: Record<(typeof TRACK_CODES)[number], TrackPayee> = {
  "T-1": { payee: "Mishka Tiwari", upiId: "mishkatiwari2210@okaxis", qrUrl: "/assets/finale/qr-track-1.jpeg" },
  "T-2": { payee: "Kamal Karteek U", upiId: "9108055864@ptsbi", qrUrl: "/assets/finale/qr-track-2.jpeg" },
  "T-3": { payee: "Samrudh P", upiId: "samrudhprakash3084@oksbi", qrUrl: "/assets/finale/qr-track-3.jpeg" },
  "T-4": { payee: "Atharv Dixit", upiId: "atharvdixit06@okhdfcbank", qrUrl: "/assets/finale/qr-track-4.jpeg" },
};

/** a track's payee: FINALE_PAYMENT_T1_* etc. override the defaults above field by field,
 *  then FINALE_PAYMENT_DEFAULT_* fills anything still blank */
function payeeFor(track: string): TrackPayee | null {
  const known = TRACK_CODES.includes(track as (typeof TRACK_CODES)[number]) ? (track as (typeof TRACK_CODES)[number]) : null;
  const slot = known ? known.replace("-", "") : "DEFAULT";
  const builtIn = known ? TRACK_PAYEES[known] : undefined;
  const read = (field: string, fallback?: string) => env(`FINALE_PAYMENT_${slot}_${field}`) ?? fallback ?? env(`FINALE_PAYMENT_DEFAULT_${field}`);
  const upiId = read("UPI_ID", builtIn?.upiId);
  // QR_URL=generate swaps the QR card for one the site draws, which carries the exact amount
  const qrSetting = read("QR_URL", builtIn?.qrUrl);
  const qrUrl = qrSetting === "generate" ? undefined : qrSetting;
  if (!upiId && !qrUrl) return null;
  return { payee: read("PAYEE_NAME", builtIn?.payee) ?? "CodeRIT", upiId, qrUrl };
}

/** what the team pays and how: null when the track (or the fee) isn't configured yet */
export async function paymentInfo(track: string, teamCode: string, attendees: number): Promise<PaymentInfo | null> {
  const payee = payeeFor(track);
  const teamFee = fee();
  if (!payee || teamFee.amount === 0) return null;

  const due = teamFee.perMember ? teamFee.amount * Math.max(attendees, 1) : teamFee.amount;
  let upiLink: string | undefined;
  let qr = payee.qrUrl;
  if (payee.upiId) {
    const params = new URLSearchParams({ pa: payee.upiId, pn: payee.payee, am: due.toFixed(2), cu: "INR", tn: `wHACKiest finale ${teamCode}` });
    upiLink = `upi://pay?${params.toString().replace(/\+/g, "%20")}`;
    // a generated code carries the exact amount and the team number, so payments are easy to match
    if (!qr) {
      const svg = await QRCode.toString(upiLink, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#050505", light: "#fff9ec" } });
      qr = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
    }
  }
  return { payee: payee.payee, upiId: payee.upiId, qr, upiLink, fee: teamFee };
}

/** which tracks are missing payment details, for the desk's setup warnings */
export function paymentGaps() {
  const gaps: string[] = [];
  if (fee().amount === 0) gaps.push("FINALE_FEE_AMOUNT is not set.");
  for (const code of TRACK_CODES) if (!payeeFor(code)) gaps.push(`No UPI ID or QR for ${code}.`);
  return gaps;
}
