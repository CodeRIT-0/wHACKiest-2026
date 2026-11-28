import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { getFinaleSettings } from "@/models/FinaleSettings";
import { rsvpDeadline } from "@/lib/finale/config";
import { deskGuard } from "@/lib/finale/guards";
import { crash, ok } from "@/lib/finale/http";
import { deskStats, toDeskTeam } from "@/lib/finale/views";

const codeOrder = (code: string) => (code.startsWith("S") ? 0 : 1) * 10_000 + (Number(code.replace(/\D/g, "")) || 0);

// GET /api/finale/desk/teams - desk: every team with its RSVP, the dashboard numbers and switches
export async function GET(request: NextRequest) {
  try {
    const guard = deskGuard(request);
    if (guard.error) return guard.error;
    await connectToDatabase();
    const [docs, settings] = await Promise.all([FinaleTeam.find({}).lean(), getFinaleSettings()]);
    const teams = docs.map(toDeskTeam).sort((a, b) => codeOrder(a.code) - codeOrder(b.code));
    return ok({
      teams,
      stats: deskStats(teams),
      settings: {
        rsvpOpen: settings?.rsvpOpen ?? true,
        deadline: rsvpDeadline()?.toISOString(),
        announcement: { published: settings?.announcement?.published ?? false, scope: settings?.announcement?.scope ?? "approved" },
        updatedBy: settings?.updatedBy,
      },
    });
  } catch (err) {
    return crash(err, "desk teams");
  }
}
