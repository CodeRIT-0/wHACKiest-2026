import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { finaleSecret } from "./config";

// Small signed tokens: base64url(JSON payload) + "." + HMAC. Each kind of token signs with its
// own purpose mixed into the key, so a team's RSVP token can never pass as a desk session.

type Purpose = "rsvp" | "desk";
type Signed = { exp: number };

const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const mac = (purpose: Purpose, body: string) => createHmac("sha256", `${purpose}:${finaleSecret()}`).update(body).digest("base64url");

export function signToken<T extends object>(purpose: Purpose, payload: T, ttlSeconds: number) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds }));
  return `${body}.${mac(purpose, body)}`;
}

export function readToken<T extends object>(purpose: Purpose, token: string | null | undefined): (T & Signed) | null {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(mac(purpose, body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T & Signed;
    return payload.exp * 1000 > Date.now() ? payload : null;
  } catch {
    return null;
  }
}

/** compares hashes in constant time, so response timing can't reveal how close a guess was */
export function sameSecret(given: string | null | undefined, secret: string) {
  if (!given) return false;
  const digest = (v: string) => createHash("sha256").update(v).digest();
  return timingSafeEqual(digest(given), digest(secret));
}
