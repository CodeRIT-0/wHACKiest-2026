import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { ConfigError } from "./config";

// Response helpers for the finale API. Nothing here is cacheable: every answer is about one
// team or the organisers' live view.

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export const ok = <T extends object>(data: T, status = 200) => NextResponse.json({ success: true, ...data }, { status, headers: NO_STORE });

export const fail = (status: number, error: string, extra: object = {}) => NextResponse.json({ success: false, error, ...extra }, { status, headers: NO_STORE });

/** unexpected errors are logged in full but only summarised to the caller */
export function crash(err: unknown, context: string) {
  // Next's own control-flow errors (e.g. stopping a build-time prerender at request.cookies) pass through
  unstable_rethrow(err);
  if (err instanceof ConfigError) {
    console.error(`[finale] ${context}: ${err.message}`);
    return fail(503, "This isn't set up yet. Please try again later or contact the organisers.");
  }
  console.error(`[finale] ${context}`, err);
  return fail(500, "Something went wrong on our side. Please try again in a minute.");
}

/** the team-facing RSVP endpoints answer this while RSVP_PAGE_ENABLED is false */
export const rsvpOffline = () => fail(404, "Not found.");

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}
