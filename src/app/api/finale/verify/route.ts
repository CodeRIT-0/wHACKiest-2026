import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { getFinaleSettings } from "@/models/FinaleSettings";
import { RSVP_PAGE_ENABLED, parseIdentifier } from "@/content/finale";
import { RSVP_TOKEN_HOURS } from "@/lib/finale/guards";
import { crash, fail, ok, readJson, rsvpOffline } from "@/lib/finale/http";
import { allow, clientIp } from "@/lib/finale/rate-limit";
import { signToken } from "@/lib/finale/tokens";
import { leaderOf, toTeamView } from "@/lib/finale/views";

// POST /api/finale/verify { id, identifier } - public: the leader proves the team is theirs with
// the email or phone number they registered with. Returns the team and a 2-hour RSVP token.
export async function POST(request: Request) {
  if (!RSVP_PAGE_ENABLED) return rsvpOffline();
  try {
    const ip = clientIp(request);
    const body = await readJson<{ id?: unknown; identifier?: unknown }>(request);
    const id = typeof body?.id === "string" ? body.id : "";
    const identifier = parseIdentifier(typeof body?.identifier === "string" ? body.identifier : "");
    if (!isValidObjectId(id)) return fail(400, "Pick your team from the search results first.");
    if (!identifier) return fail(400, "Enter the leader's email, or their 10-digit phone number.", { field: "identifier" });
    if (!allow(`verify:${ip}`, 30, 15 * 60_000) || !allow(`verify:${ip}:${id}`, 8, 15 * 60_000)) {
      return fail(429, "Too many attempts. Wait 15 minutes, or contact the organisers if you're stuck.");
    }

    await connectToDatabase();
    const team = await FinaleTeam.findById(id).lean();
    if (!team) return fail(404, "That team isn't on the list any more. Search again.");
    const lead = leaderOf(team);
    const matches = lead && (identifier.kind === "email" ? lead.email === identifier.value : lead.phone === identifier.value);
    if (!matches) {
      return fail(403, "That doesn't match the team leader's registered email or phone. Only the leader can RSVP for the team.", { field: "identifier" });
    }

    const settings = await getFinaleSettings();
    const token = signToken("rsvp", { team: String(team._id) }, RSVP_TOKEN_HOURS * 3600);
    return ok({ token, team: await toTeamView(team, settings?.rsvpOpen ?? true) });
  } catch (err) {
    return crash(err, "verify");
  }
}
