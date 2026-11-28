import type { NextRequest } from "next/server";
import { isValidObjectId } from "mongoose";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { deskUser, sameOrigin, type DeskUser } from "./desk-auth";
import { fail } from "./http";
import { readToken } from "./tokens";

// The two ways into the finale API: a team's RSVP token (from verifying the leader's email or
// phone) and an organiser's desk session.

export const RSVP_TOKEN_HOURS = 2;

export function teamIdFromToken(request: Request) {
  const header = request.headers.get("authorization");
  const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;
  const payload = readToken<{ team: string }>("rsvp", token);
  return payload && isValidObjectId(payload.team) ? payload.team : null;
}

export async function teamForToken(request: Request) {
  const id = teamIdFromToken(request);
  if (!id) return { error: fail(401, "Your session ran out. Find your team again to continue.", { expired: true }) };
  await connectToDatabase();
  const team = await FinaleTeam.findById(id);
  if (!team) return { error: fail(404, "That team is no longer on the list. Contact the organisers.") };
  return { team };
}

/** a signed-in organiser, and for writes, a request from this site */
export function deskGuard(request: NextRequest, { write = false } = {}): { user: DeskUser; error?: undefined } | { user?: undefined; error: Response } {
  const user = deskUser(request);
  if (!user) return { error: fail(401, "Signed out. Sign in to the desk again.", { signedOut: true }) };
  if (write && !sameOrigin(request)) return { error: fail(403, "Request blocked: it didn't come from the desk.") };
  return { user };
}
