import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { getFinaleSettings } from "@/models/FinaleSettings";
import { MAX_SCREENSHOT_MB, amountDue, checkScreenshot, normaliseTxn, parseIstDateTime, validateRsvp, RSVP_PAGE_ENABLED, type RsvpDraft } from "@/content/finale";
import { fee, isPastDeadline, paymentInfo } from "@/lib/finale/config";
import { driveConfigured, uploadToDrive } from "@/lib/finale/drive";
import { teamForToken } from "@/lib/finale/guards";
import { crash, fail, ok, rsvpOffline } from "@/lib/finale/http";
import { allow, clientIp } from "@/lib/finale/rate-limit";
import { toTeamView } from "@/lib/finale/views";

/** what the file's first bytes say it is; the browser's declared type isn't trusted */
function sniffImage(bytes: Buffer): "image/png" | "image/jpeg" | "image/webp" | null {
  if (bytes.length > 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
const safeName = (s: string) => s.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 60);
const text = (form: FormData, key: string) => {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
};

// POST /api/finale/rsvp (multipart/form-data) - with an RSVP token: confirm who is coming and send
// the payment proof. Re-submitting replaces the previous answer until the organisers approve it.
export async function POST(request: Request) {
  if (!RSVP_PAGE_ENABLED) return rsvpOffline();
  try {
    if (!allow(`rsvp:${clientIp(request)}`, 12, 10 * 60_000)) return fail(429, "Too many submissions. Wait a few minutes and try again.");
    const found = await teamForToken(request);
    if (found.error) return found.error;
    const team = found.team;

    const settings = await getFinaleSettings();
    if (!(settings?.rsvpOpen ?? true) || isPastDeadline()) return fail(403, "RSVPs for the finale are closed. Contact the organisers if you still need to confirm.");
    if (team.status !== "Shortlisted") {
      return fail(403, team.status === "Waitlisted" ? "Your team is on the waitlist. We'll email you if a spot opens up." : "This team has withdrawn from the finale.");
    }
    if (team.rsvp.status === "approved") return fail(409, "Your RSVP is already approved. Contact the organisers to change anything.");
    if (!driveConfigured()) {
      console.error("[finale] rsvp: Google Drive is not configured");
      return fail(503, "Uploads aren't set up yet. Please try again later.");
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return fail(413, `The upload was too large or got cut off. Keep the screenshot under ${MAX_SCREENSHOT_MB} MB and try again.`);
    }
    // bots fill every field, people never see this one
    if (text(form, "website")) return ok({ team: await toTeamView(team.toObject(), true) });

    // the whole team attends the finale: every member on the roster is confirmed
    const attending = team.members.map((_, i) => String(i));

    const draft: RsvpDraft = {
      attending,
      transactionId: text(form, "transactionId"),
      payerName: text(form, "payerName"),
      payerUpi: text(form, "payerUpi"),
      amountPaid: text(form, "amountPaid"),
      paidAt: text(form, "paidAt"),
      note: text(form, "note"),
      agreed: text(form, "agreed") === "true",
    };
    const due = amountDue(fee(), attending.length);
    const errors = validateRsvp(draft, { rosterSize: team.members.length, amountDue: due });

    const file = form.get("screenshot");
    const screenshotError = checkScreenshot(file instanceof File ? file : null);
    if (screenshotError) errors.screenshot = screenshotError;
    const first = Object.keys(errors)[0];
    if (first) return fail(400, errors[first]!, { field: first, errors });

    const bytes = Buffer.from(await (file as File).arrayBuffer());
    const mimeType = sniffImage(bytes);
    if (!mimeType) return fail(400, "That file isn't a PNG, JPG or WebP image. Take a fresh screenshot and upload it.", { field: "screenshot" });

    const payment = await paymentInfo(team.track, team.code, attending.length);
    if (!payment) return fail(503, "Payment details for your track aren't set up yet. Please try again later.");

    const transactionId = normaliseTxn(draft.transactionId);
    await connectToDatabase();
    const reused = await FinaleTeam.exists({ _id: { $ne: team._id }, "rsvp.payment.transactionId": transactionId });
    if (reused) return fail(409, "This transaction ID was already submitted by another team. Check it, or contact the organisers.", { field: "transactionId" });

    const now = new Date();
    const stamp = now.toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const uploaded = await uploadToDrive({
      name: `${team.code}_${safeName(team.teamName)}_${transactionId}_${stamp}.${EXT[mimeType]}`,
      mimeType,
      data: bytes,
      description: `wHACKiest 2026 finale payment · ${team.code} ${team.teamName} · ${team.track} · txn ${transactionId}`,
    });

    const members = team.members.map((m, i) => ({ name: m.name, role: m.role, phone: m.phone, email: m.email, attending: attending.includes(String(i)) }));
    const resubmitting = team.rsvp.status !== "not_started";
    const note = draft.note.trim();

    // the filter keeps an approval that landed while this upload was running
    const updated = await FinaleTeam.findOneAndUpdate(
      { _id: team._id, "rsvp.status": { $ne: "approved" }, status: "Shortlisted" },
      {
        $set: {
          members,
          "rsvp.status": "submitted",
          "rsvp.submittedAt": now,
          "rsvp.attendeeCount": attending.length,
          "rsvp.amountDue": due,
          "rsvp.payment": {
            transactionId,
            payerName: draft.payerName.trim(),
            ...(draft.payerUpi.trim() ? { payerUpi: draft.payerUpi.trim() } : {}),
            amountPaid: Number(draft.amountPaid),
            paidAt: parseIstDateTime(draft.paidAt),
            screenshot: { driveFileId: uploaded.id, name: uploaded.name, mimeType, size: bytes.length, webViewLink: uploaded.webViewLink },
          },
          ...(note ? { "rsvp.note": note } : {}),
          "rsvp.paymentCheck": "unchecked",
        },
        // a fresh submission needs a fresh review
        $unset: { "rsvp.paymentCheckedAt": 1, "rsvp.paymentCheckedBy": 1, "rsvp.reviewedAt": 1, "rsvp.reviewedBy": 1, "rsvp.reviewNote": 1, ...(note ? {} : { "rsvp.note": 1 }) },
        $inc: { "rsvp.submissions": 1 },
        $push: {
          history: {
            at: now,
            action: resubmitting ? "resubmitted" : "submitted",
            by: "team",
            note: `${attending.length} attending · ₹${Number(draft.amountPaid)} · txn ${transactionId} · file ${uploaded.id}`,
          },
        },
      },
      { returnDocument: "after", runValidators: true },
    );
    if (!updated) return fail(409, "Your RSVP changed while this was uploading. Reload the page to see the latest.");

    return ok({ team: await toTeamView(updated.toObject(), true) }, resubmitting ? 200 : 201);
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      return fail(409, "This transaction ID was already submitted by another team. Check it, or contact the organisers.", { field: "transactionId" });
    }
    return crash(err, "rsvp");
  }
}
