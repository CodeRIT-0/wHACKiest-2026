import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { RSVP_PAGE_ENABLED, parseIdentifier } from "@/content/finale";
import { crash, fail, ok, readJson, rsvpOffline } from "@/lib/finale/http";
import { allow, clientIp } from "@/lib/finale/rate-limit";
import { leaderOf, toSearchHit } from "@/lib/finale/views";

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

// POST /api/finale/search { q } - public: find a team by team name, leader name, or any
// member's email or phone. Returns names and masked hints only; opening the team needs the
// leader's own email or phone (POST /api/finale/verify).
export async function POST(request: Request) {
  if (!RSVP_PAGE_ENABLED) return rsvpOffline();
  try {
    if (!allow(`search:${clientIp(request)}`, 40, 60_000)) return fail(429, "Too many searches. Wait a minute and try again.");
    const body = await readJson<{ q?: unknown }>(request);
    const q = typeof body?.q === "string" ? body.q.trim().slice(0, 100) : "";
    const identifier = parseIdentifier(q);
    const needle = squash(q);
    if (!identifier && needle.length < 3) return fail(400, "Type at least 3 letters of your team or leader name, or a full email or phone number.");

    await connectToDatabase();
    const teams = await FinaleTeam.find({}, { code: 1, status: 1, track: 1, teamName: 1, members: 1, rsvp: 1 }).lean();

    let hits;
    if (identifier) {
      hits = teams.filter((t) => t.members.some((m) => (identifier.kind === "email" ? m.email === identifier.value : m.phone === identifier.value)));
    } else {
      // exact team names first, then names that start with it, then anywhere in a team or leader name
      const score = (t: (typeof teams)[number]) => {
        const name = squash(t.teamName);
        const lead = leaderOf(t);
        if (name === needle) return 0;
        if (name.startsWith(needle)) return 1;
        if (name.includes(needle)) return 2;
        if (lead && squash(lead.name).includes(needle)) return 3;
        return -1;
      };
      hits = teams
        .map((t) => ({ t, s: score(t) }))
        .filter((x) => x.s >= 0)
        .sort((a, b) => a.s - b.s || a.t.teamName.localeCompare(b.t.teamName))
        .map((x) => x.t);
    }

    return ok({ data: hits.slice(0, 6).map(toSearchHit), more: Math.max(hits.length - 6, 0) });
  } catch (err) {
    return crash(err, "search");
  }
}
