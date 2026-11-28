import { createSign } from "node:crypto";
import { ConfigError, env } from "./config";

// Payment screenshots go to one private Google Drive folder (GOOGLE_DRIVE_FOLDER_ID). Files are
// never made public: the desk streams them back through /api/finale/desk/teams/[id]/screenshot.
//
// Three ways to reach Drive (docs/finale-rsvp.md walks through each):
// - a Google Apps Script web app (apps-script/finale-uploads): GOOGLE_DRIVE_SCRIPT_URL +
//   GOOGLE_DRIVE_SCRIPT_SECRET. Runs as the folder owner; no Google Cloud project needed.
//   Used whenever it's set; the folder ID then lives in the script.
// - a service account: GOOGLE_SERVICE_ACCOUNT_EMAIL + GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY.
//   Service accounts have no storage of their own, so the folder must be in a Shared Drive
//   with the account added as a Content manager.
// - a Google account's OAuth refresh token: GOOGLE_OAUTH_CLIENT_ID + GOOGLE_OAUTH_CLIENT_SECRET +
//   GOOGLE_OAUTH_REFRESH_TOKEN. Works with a folder in an ordinary My Drive.

const SCOPE = "https://www.googleapis.com/auth/drive";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

let cached: { token: string; expires: number } | null = null;

export function driveFolderId() {
  const id = env("GOOGLE_DRIVE_FOLDER_ID");
  if (!id) throw new ConfigError("GOOGLE_DRIVE_FOLDER_ID is not set.");
  return id;
}

function appsScript() {
  const url = env("GOOGLE_DRIVE_SCRIPT_URL");
  const secret = env("GOOGLE_DRIVE_SCRIPT_SECRET");
  return url && secret ? { url, secret } : null;
}

/** one call to the Apps Script web app; it answers { ok, ... } or { ok: false, error } */
async function callScript<T extends object>(payload: Record<string, unknown>): Promise<T> {
  const script = appsScript()!;
  // Apps Script answers a POST with a redirect to the result, which fetch follows
  const res = await fetch(script.url, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ ...payload, secret: script.secret }),
    redirect: "follow",
    cache: "no-store",
  });
  const text = await res.text();
  let json: { ok?: boolean; error?: string };
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`The Drive script answered ${res.status} without JSON. Check it's deployed as a web app with access "Anyone".`);
  }
  if (!json.ok) throw new Error(json.error === "unauthorized" ? "The Drive script rejected GOOGLE_DRIVE_SCRIPT_SECRET." : `Drive script: ${json.error ?? "failed"}`);
  return json as T;
}

export const driveConfigured = () =>
  Boolean(appsScript()) ||
  (Boolean(env("GOOGLE_DRIVE_FOLDER_ID")) &&
    (Boolean(env("GOOGLE_OAUTH_REFRESH_TOKEN") && env("GOOGLE_OAUTH_CLIENT_ID") && env("GOOGLE_OAUTH_CLIENT_SECRET")) ||
      Boolean(env("GOOGLE_SERVICE_ACCOUNT_EMAIL") && env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY"))));

async function tokenRequest(body: Record<string, string>) {
  const res = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error?: string; error_description?: string };
  if (!res.ok || !json.access_token) throw new Error(`Google sign-in failed: ${json.error ?? res.status} ${json.error_description ?? ""}`.trim());
  return { token: json.access_token, expires: Date.now() + (json.expires_in ?? 3600) * 1000 };
}

function serviceAccountAssertion(email: string, privateKey: string) {
  const now = Math.floor(Date.now() / 1000);
  const part = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const unsigned = `${part({ alg: "RS256", typ: "JWT" })}.${part({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat: now, exp: now + 3600 })}`;
  // keys pasted into env dashboards usually carry literal "\n"s instead of line breaks
  const key = privateKey.replace(/\\n/g, "\n");
  const signature = createSign("RSA-SHA256").update(unsigned).sign(key).toString("base64url");
  return `${unsigned}.${signature}`;
}

async function accessToken() {
  if (cached && cached.expires - 60_000 > Date.now()) return cached.token;
  const refreshToken = env("GOOGLE_OAUTH_REFRESH_TOKEN");
  const clientId = env("GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = env("GOOGLE_OAUTH_CLIENT_SECRET");
  const saEmail = env("GOOGLE_SERVICE_ACCOUNT_EMAIL");
  const saKey = env("GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY");

  if (refreshToken && clientId && clientSecret) {
    cached = await tokenRequest({ grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId, client_secret: clientSecret });
  } else if (saEmail && saKey) {
    cached = await tokenRequest({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: serviceAccountAssertion(saEmail, saKey) });
  } else {
    throw new ConfigError("Google Drive credentials are not set (a service account, or an OAuth refresh token).");
  }
  return cached.token;
}

export type DriveFile = { id: string; name: string; mimeType: string; size: number; webViewLink?: string };

/** a multipart upload: the file's details and its bytes in one request */
export async function uploadToDrive(file: { name: string; mimeType: string; data: Buffer; description?: string }): Promise<DriveFile> {
  if (appsScript()) {
    const r = await callScript<{ id: string; name: string; mimeType: string; size: number; webViewLink?: string }>({
      action: "upload",
      name: file.name,
      mimeType: file.mimeType,
      description: file.description,
      data: file.data.toString("base64"),
    });
    return { id: r.id, name: r.name, mimeType: r.mimeType, size: Number(r.size) || file.data.length, webViewLink: r.webViewLink };
  }
  const folder = driveFolderId();
  const token = await accessToken();
  const boundary = `whackiest-${crypto.randomUUID()}`;
  const metadata = JSON.stringify({ name: file.name, parents: [folder], mimeType: file.mimeType, description: file.description });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${file.mimeType}\r\n\r\n`),
    file.data,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name,mimeType,size,webViewLink", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Drive upload failed (${res.status}): ${detail.slice(0, 400)}`);
  }
  const json = (await res.json()) as { id: string; name: string; mimeType: string; size?: string; webViewLink?: string };
  return { id: json.id, name: json.name, mimeType: json.mimeType, size: Number(json.size ?? file.data.length), webViewLink: json.webViewLink };
}

/** the file's bytes, as a stream, for the desk's screenshot viewer */
export async function downloadFromDrive(fileId: string): Promise<{ body: BodyInit; contentType: string; length: string | null }> {
  if (!/^[\w-]{10,}$/.test(fileId)) throw new Error("Bad Drive file id");
  if (appsScript()) {
    const r = await callScript<{ mimeType: string; data: string }>({ action: "download", id: fileId });
    const bytes = new Uint8Array(Buffer.from(r.data, "base64"));
    return { body: bytes, contentType: r.mimeType, length: String(bytes.length) };
  }
  const token = await accessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok || !res.body) throw new Error(`Drive download failed (${res.status})`);
  return { body: res.body, contentType: res.headers.get("content-type") ?? "application/octet-stream", length: res.headers.get("content-length") };
}

/** a one-line health check for the desk: can we see the folder? */
export async function checkDriveFolder() {
  if (appsScript()) return (await callScript<{ name: string }>({ action: "check" })).name;
  const token = await accessToken();
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${driveFolderId()}?supportsAllDrives=true&fields=id,name,mimeType`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(res.status === 404 ? "The Drive folder wasn't found, or isn't shared with these credentials." : `Drive answered ${res.status}.`);
  const json = (await res.json()) as { name: string; mimeType: string };
  if (json.mimeType !== "application/vnd.google-apps.folder") throw new Error("GOOGLE_DRIVE_FOLDER_ID points at a file, not a folder.");
  return json.name;
}
