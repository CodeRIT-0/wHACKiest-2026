import { getFinaleSettings } from "@/models/FinaleSettings";
import { teamForToken } from "@/lib/finale/guards";
import { crash, ok } from "@/lib/finale/http";
import { toTeamView } from "@/lib/finale/views";

// GET /api/finale/team - with an RSVP token: the team's current details and RSVP state
// (the page calls it after a reload, and to pick up the organisers' review).
// ?attendees=3 prices a per-person fee (and its QR) for that many people.
export async function GET(request: Request) {
  try {
    const found = await teamForToken(request);
    if (found.error) return found.error;
    const settings = await getFinaleSettings();
    const requested = Number(new URL(request.url).searchParams.get("attendees"));
    const attendees = Number.isInteger(requested) && requested >= 1 && requested <= found.team.members.length ? requested : undefined;
    return ok({ team: await toTeamView(found.team.toObject(), settings?.rsvpOpen ?? true, attendees) });
  } catch (err) {
    return crash(err, "team");
  }
}
