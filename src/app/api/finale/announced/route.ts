import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { getFinaleSettings } from "@/models/FinaleSettings";
import { TRACK_CODES } from "@/content/finale";
import { crash, ok } from "@/lib/finale/http";
import { leaderOf } from "@/lib/finale/views";

const codeNumber = (code: string) => Number(code.replace(/\D/g, "")) || 0;

// GET /api/finale/announced - public: the teams on /Offline-Finale-shortlisted, once the
// organisers publish the list from the desk. Team names, tracks and leaders only.
export async function GET() {
  try {
    await connectToDatabase();
    const settings = await getFinaleSettings();
    const announcement = settings?.announcement;
    if (!announcement?.published) return ok({ published: false, data: [] });

    const filter = announcement.scope === "approved" ? { status: "Shortlisted" as const, "rsvp.status": "approved" as const } : { status: "Shortlisted" as const };
    const teams = await FinaleTeam.find(filter, { code: 1, teamName: 1, track: 1, members: 1, rsvp: 1 }).lean();
    const data = teams
      .map((t) => ({
        code: t.code,
        teamName: t.teamName,
        track: t.track,
        leader: leaderOf(t)?.name ?? "",
        size: t.rsvp?.attendeeCount || t.members.length,
      }))
      .sort((a, b) => TRACK_CODES.indexOf(a.track as (typeof TRACK_CODES)[number]) - TRACK_CODES.indexOf(b.track as (typeof TRACK_CODES)[number]) || codeNumber(a.code) - codeNumber(b.code));

    return ok({ published: true, scope: announcement.scope, publishedAt: announcement.publishedAt?.toISOString(), data });
  } catch (err) {
    return crash(err, "announced");
  }
}
