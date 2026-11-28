import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { planImport, readRoster, type StoredTeam } from "@/lib/finale/roster";
import { deskGuard } from "@/lib/finale/guards";
import { crash, fail, ok, readJson } from "@/lib/finale/http";

// POST /api/finale/desk/import { csv, apply } - desk: load the shortlist sheet (saved as CSV).
// Without `apply` it only previews. Teams are matched by Team No; re-importing updates names,
// tracks and members but never touches RSVPs, payments or reviews, and never deletes a team.
export async function POST(request: NextRequest) {
  try {
    const guard = deskGuard(request, { write: true });
    if (guard.error) return guard.error;
    const body = await readJson<{ csv?: unknown; apply?: unknown }>(request);
    const csv = typeof body?.csv === "string" ? body.csv : "";
    if (!csv.trim()) return fail(400, "Choose the CSV file first.");
    if (csv.length > 2_000_000) return fail(413, "That file is too big for a shortlist.");

    const roster = readRoster(csv);
    if (roster.errors.length) return ok({ applied: false, rows: roster.rows, teams: roster.teams.length, errors: roster.errors, warnings: roster.warnings });

    await connectToDatabase();
    const existing = (await FinaleTeam.find({}, { code: 1, status: 1, statusOverride: 1, track: 1, teamName: 1, members: 1 }).lean()) as unknown as StoredTeam[];
    const plan = planImport(roster.teams, existing);
    const summary = {
      rows: roster.rows,
      teams: roster.teams.length,
      shortlisted: roster.teams.filter((t) => t.status === "Shortlisted").length,
      waitlisted: roster.teams.filter((t) => t.status === "Waitlisted").length,
      added: plan.added,
      updated: plan.updated,
      unchanged: plan.unchanged,
      notInSheet: plan.notInSheet,
      errors: [] as string[],
      warnings: roster.warnings,
    };

    if (body?.apply !== true) return ok({ applied: false, ...summary });
    if (plan.ops.length) await FinaleTeam.bulkWrite(plan.ops as Parameters<typeof FinaleTeam.bulkWrite>[0], { ordered: false });
    console.info(`[finale] import by ${guard.user.name}: +${plan.added.length} ~${plan.updated.length}`);
    return ok({ applied: true, ...summary });
  } catch (err) {
    return crash(err, "desk import");
  }
}
