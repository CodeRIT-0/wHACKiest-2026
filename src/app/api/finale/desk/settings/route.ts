import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleSettings from "@/models/FinaleSettings";
import { deskGuard } from "@/lib/finale/guards";
import { crash, fail, ok, readJson } from "@/lib/finale/http";

type Body = { rsvpOpen?: unknown; announcement?: { published?: unknown; scope?: unknown } };

// PATCH /api/finale/desk/settings { rsvpOpen?, announcement?: { published?, scope? } } - desk:
// open or close RSVPs, and publish or hide the public finale list.
export async function PATCH(request: NextRequest) {
  try {
    const guard = deskGuard(request, { write: true });
    if (guard.error) return guard.error;
    const body = await readJson<Body>(request);
    const set: Record<string, unknown> = { updatedBy: guard.user.name };
    if (typeof body?.rsvpOpen === "boolean") set.rsvpOpen = body.rsvpOpen;
    const a = body?.announcement;
    if (typeof a?.published === "boolean") {
      set["announcement.published"] = a.published;
      if (a.published) set["announcement.publishedAt"] = new Date();
    }
    if (a?.scope === "approved" || a?.scope === "shortlisted") set["announcement.scope"] = a.scope;
    if (Object.keys(set).length === 1) return fail(400, "Nothing to change.");

    await connectToDatabase();
    const settings = await FinaleSettings.findOneAndUpdate({ key: "finale" }, { $set: set, $setOnInsert: { key: "finale" } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).lean();
    console.info(`[finale] settings by ${guard.user.name}:`, JSON.stringify(set));
    return ok({
      settings: { rsvpOpen: settings!.rsvpOpen, announcement: { published: settings!.announcement.published, scope: settings!.announcement.scope }, updatedBy: settings!.updatedBy },
    });
  } catch (err) {
    return crash(err, "desk settings");
  }
}
