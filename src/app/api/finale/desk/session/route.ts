import type { NextRequest } from "next/server";
import { env, finaleSecret, paymentGaps } from "@/lib/finale/config";
import { checkDeskPassword, deskCookie, deskPasswordConfigured, deskUser, newDeskSession, sameOrigin } from "@/lib/finale/desk-auth";
import { checkDriveFolder, driveConfigured } from "@/lib/finale/drive";
import { crash, fail, ok, readJson } from "@/lib/finale/http";
import { allow, clientIp } from "@/lib/finale/rate-limit";

function setupReport() {
  const problems: string[] = [];
  try {
    finaleSecret();
  } catch (err) {
    problems.push((err as Error).message);
  }
  if (!env("MONGODB_URI") && !env("MONGODB_URL")) problems.push("MONGODB_URI is not set.");
  if (!driveConfigured()) problems.push("Google Drive isn't configured: teams can't upload screenshots.");
  return [...problems, ...paymentGaps()];
}

// GET /api/finale/desk/session - who is signed in, plus what still needs setting up.
// ?check=drive also tries the Drive folder.
export async function GET(request: NextRequest) {
  try {
    const user = deskUser(request);
    if (!user) return ok({ user: null, configured: deskPasswordConfigured() });
    let drive: { ok: boolean; message: string } | undefined;
    if (request.nextUrl.searchParams.get("check") === "drive") {
      try {
        drive = { ok: true, message: `Connected to “${await checkDriveFolder()}”.` };
      } catch (err) {
        drive = { ok: false, message: (err as Error).message };
      }
    }
    return ok({ user, configured: true, setup: setupReport(), drive });
  } catch (err) {
    return crash(err, "desk session");
  }
}

// POST /api/finale/desk/session { password, name } - sign in
export async function POST(request: NextRequest) {
  try {
    if (!sameOrigin(request)) return fail(403, "Request blocked.");
    if (!deskPasswordConfigured()) return fail(503, "FINALE_ADMIN_PASSWORD isn't set on the server.");
    if (!allow(`desk-login:${clientIp(request)}`, 8, 15 * 60_000)) return fail(429, "Too many attempts. Wait 15 minutes.");
    const body = await readJson<{ password?: unknown; name?: unknown }>(request);
    const name = typeof body?.name === "string" ? body.name.trim().replace(/\s+/g, " ").slice(0, 40) : "";
    const password = typeof body?.password === "string" ? body.password : "";
    if (name.length < 2) return fail(400, "Enter your name. It goes on every decision you make, for the record.", { field: "name" });
    if (!checkDeskPassword(password)) {
      // a short pause makes guessing slower without bothering a person
      await new Promise((r) => setTimeout(r, 600));
      return fail(401, "Wrong password.", { field: "password" });
    }
    const response = ok({ user: { name } });
    response.cookies.set(deskCookie(newDeskSession(name)));
    return response;
  } catch (err) {
    return crash(err, "desk sign-in");
  }
}

// DELETE /api/finale/desk/session - sign out
export async function DELETE(request: NextRequest) {
  if (!sameOrigin(request)) return fail(403, "Request blocked.");
  const response = ok({ user: null });
  response.cookies.set(deskCookie("", 0));
  return response;
}
