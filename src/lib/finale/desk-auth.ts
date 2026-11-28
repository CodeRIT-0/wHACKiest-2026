import type { NextRequest } from "next/server";
import { env } from "./config";
import { readToken, sameSecret, signToken } from "./tokens";

// The organisers' desk signs in with one shared password (FINALE_ADMIN_PASSWORD) and a name for
// the audit log. The session is an httpOnly, SameSite=Strict cookie the page's script can't read,
// so screenshots can load straight from /api/finale/desk/... with no key in the URL or storage.

export const DESK_COOKIE = "finale_desk";
export const DESK_SESSION_HOURS = 12;

export type DeskUser = { name: string };

export const deskPasswordConfigured = () => Boolean(env("FINALE_ADMIN_PASSWORD"));

export function checkDeskPassword(given: string) {
  const password = env("FINALE_ADMIN_PASSWORD");
  return Boolean(password) && sameSecret(given, password!);
}

export const newDeskSession = (name: string) => signToken("desk", { name }, DESK_SESSION_HOURS * 3600);

export const deskCookie = (value: string, maxAge = DESK_SESSION_HOURS * 3600) => ({
  name: DESK_COOKIE,
  value,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge,
});

export function deskUser(request: NextRequest): DeskUser | null {
  const session = readToken<DeskUser>("desk", request.cookies.get(DESK_COOKIE)?.value);
  return session ? { name: session.name } : null;
}

/** writes must come from this site's own pages (SameSite covers most of this; belt and braces) */
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch {
    return false;
  }
}
