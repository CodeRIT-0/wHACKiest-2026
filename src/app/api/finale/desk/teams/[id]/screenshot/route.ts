import type { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { downloadFromDrive } from "@/lib/finale/drive";
import { deskGuard } from "@/lib/finale/guards";
import { crash, fail } from "@/lib/finale/http";

// GET /api/finale/desk/teams/[id]/screenshot - desk: the team's payment screenshot, streamed from
// the private Drive folder. The session cookie authorises it, so it works as a plain <img src>.
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const guard = deskGuard(request);
    if (guard.error) return guard.error;
    const { id } = await params;
    if (!isValidObjectId(id)) return fail(404, "Team not found.");
    await connectToDatabase();
    const team = await FinaleTeam.findById(id, { "rsvp.payment.screenshot": 1 }).lean();
    const shot = team?.rsvp?.payment?.screenshot;
    if (!shot?.driveFileId) return fail(404, "No screenshot for this team.");

    const file = await downloadFromDrive(shot.driveFileId);
    const type = ["image/png", "image/jpeg", "image/webp"].includes(shot.mimeType) ? shot.mimeType : "application/octet-stream";
    return new Response(file.body, {
      headers: {
        "Content-Type": type,
        ...(file.length ? { "Content-Length": file.length } : {}),
        "Content-Disposition": `inline; filename="${shot.name.replace(/"/g, "")}"`,
        // private to this signed-in browser; the image can't be sniffed into anything else
        "Cache-Control": "private, max-age=600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      },
    });
  } catch (err) {
    return crash(err, "desk screenshot");
  }
}
