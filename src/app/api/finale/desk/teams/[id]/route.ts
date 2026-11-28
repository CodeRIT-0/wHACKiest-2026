import type { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { TEAM_STATUSES, type TeamStatus } from "@/content/finale";
import { deskGuard } from "@/lib/finale/guards";
import { crash, fail, ok, readJson } from "@/lib/finale/http";
import { toDeskTeam } from "@/lib/finale/views";

type Body = { action?: string; note?: unknown; status?: unknown };

const ACTIONS = ["verify-payment", "flag-payment", "clear-payment-check", "approve", "reject", "reopen", "set-status"] as const;
type Action = (typeof ACTIONS)[number];

// PATCH /api/finale/desk/teams/[id] { action, note?, status? } - desk: review a team's RSVP.
// Approving needs a verified payment; rejecting needs a reason, which the team sees.
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = deskGuard(request, { write: true });
    if (guard.error) return guard.error;
    const { id } = await params;
    if (!isValidObjectId(id)) return fail(404, "Team not found.");
    const body = await readJson<Body>(request);
    const action = body?.action as Action;
    if (!ACTIONS.includes(action)) return fail(400, "Unknown action.");
    const note = typeof body?.note === "string" ? body.note.trim().slice(0, 500) : "";

    await connectToDatabase();
    const team = await FinaleTeam.findById(id);
    if (!team) return fail(404, "Team not found.");
    const { rsvp } = team;
    const by = guard.user.name;
    const now = new Date();
    const hasPayment = Boolean(rsvp.payment) && rsvp.status !== "not_started";

    switch (action) {
      case "verify-payment":
      case "flag-payment":
      case "clear-payment-check":
        if (!hasPayment) return fail(409, "This team hasn't sent a payment yet.");
        rsvp.paymentCheck = action === "verify-payment" ? "verified" : action === "flag-payment" ? "mismatch" : "unchecked";
        rsvp.paymentCheckedAt = now;
        rsvp.paymentCheckedBy = by;
        // a payment that turns out wrong can't stay approved
        if (action !== "verify-payment" && rsvp.status === "approved") rsvp.status = "submitted";
        break;
      case "approve":
        if (team.status !== "Shortlisted") return fail(409, `${team.code} is ${team.status.toLowerCase()}; move it to the shortlist first.`);
        if (!hasPayment) return fail(409, "This team hasn't submitted an RSVP yet.");
        if (rsvp.paymentCheck !== "verified") return fail(409, "Verify the payment before approving.");
        rsvp.status = "approved";
        rsvp.reviewedAt = now;
        rsvp.reviewedBy = by;
        rsvp.reviewNote = note || undefined;
        break;
      case "reject":
        if (!hasPayment) return fail(409, "This team hasn't submitted an RSVP yet.");
        if (note.length < 5) return fail(400, "Write the reason. The team sees it and can fix their RSVP.", { field: "note" });
        rsvp.status = "rejected";
        rsvp.reviewedAt = now;
        rsvp.reviewedBy = by;
        rsvp.reviewNote = note;
        break;
      case "reopen":
        if (rsvp.status !== "approved" && rsvp.status !== "rejected") return fail(409, "Only an approved or rejected RSVP can be reopened.");
        rsvp.status = "submitted";
        rsvp.reviewNote = undefined;
        rsvp.reviewedAt = undefined;
        rsvp.reviewedBy = undefined;
        break;
      case "set-status": {
        const status = body?.status as TeamStatus;
        if (!TEAM_STATUSES.includes(status)) return fail(400, "Status must be Shortlisted, Waitlisted or Withdrawn.");
        if (status === team.status) return ok({ team: toDeskTeam(team.toObject()) });
        // a team that leaves the shortlist loses its approval along with it
        if (status !== "Shortlisted" && rsvp.status === "approved") rsvp.status = "submitted";
        team.status = status;
        team.statusOverride = true;
        break;
      }
    }

    const detail = action === "set-status" ? `→ ${team.status}` : note;
    team.history.push({ at: now, action, by, ...(detail ? { note: detail } : {}) });
    await team.save();
    return ok({ team: toDeskTeam(team.toObject()) });
  } catch (err) {
    return crash(err, "desk review");
  }
}
