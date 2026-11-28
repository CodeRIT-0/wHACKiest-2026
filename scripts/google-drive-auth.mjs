// Gets the Google refresh token the finale RSVP uses to upload payment screenshots to Drive.
//
//   npm run finale:drive-auth            (prints the token)
//   npm run finale:drive-auth -- --save  (also writes it into .env.local)
//
// Needs GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env.local, from an OAuth client
// of type "Desktop app" (docs/finale-rsvp.md). Opens Google's sign-in in your browser: sign in as
// the account that owns the Drive folder and allow access. Google sends the answer back to a
// one-off server on 127.0.0.1, so nothing leaves this machine except the call to Google.

import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { exec } from "node:child_process";

const clean = (v) => v?.replace(/^["']|["']$/g, "").trim() || undefined;
const clientId = clean(process.env.GOOGLE_OAUTH_CLIENT_ID);
const clientSecret = clean(process.env.GOOGLE_OAUTH_CLIENT_SECRET);
const folderId = clean(process.env.GOOGLE_DRIVE_FOLDER_ID);
const save = process.argv.includes("--save");

if (!clientId || !clientSecret) {
  console.error("Set GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in .env.local first (see docs/finale-rsvp.md).");
  process.exit(1);
}

const state = randomBytes(16).toString("hex");

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1");
  if (url.pathname !== "/") return void res.writeHead(404).end();
  const reply = (ok, text) => {
    res.writeHead(ok ? 200 : 400, { "Content-Type": "text/html; charset=utf-8" });
    res.end(`<body style="font:16px system-ui;padding:40px;background:#fff9ec"><h2>${ok ? "Done." : "That didn't work."}</h2><p>${text}</p></body>`);
  };
  if (url.searchParams.get("state") !== state) return reply(false, "Unexpected request. Run the command again.");
  const error = url.searchParams.get("error");
  if (error) {
    reply(false, `Google said: ${error}. Run the command again.`);
    return finish(1, `Google said: ${error}`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri, grant_type: "authorization_code" }),
    });
    const token = await tokenRes.json();
    if (!token.refresh_token) throw new Error(token.error_description || token.error || "Google didn't return a refresh token.");

    let folderNote = "";
    if (folderId) {
      const f = await fetch(`https://www.googleapis.com/drive/v3/files/${folderId}?supportsAllDrives=true&fields=name,mimeType,capabilities(canAddChildren)`, {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      const folder = await f.json();
      folderNote = f.ok
        ? folder.capabilities?.canAddChildren
          ? `Can upload into the folder “${folder.name}”.`
          : `Found “${folder.name}”, but this account can't add files to it. Sign in as its owner or an editor.`
        : "This account can't see GOOGLE_DRIVE_FOLDER_ID. Sign in as the folder's owner, or share the folder with this account as an editor.";
    }

    if (save) saveToEnv("GOOGLE_OAUTH_REFRESH_TOKEN", token.refresh_token);
    reply(true, `${folderNote} You can close this tab and go back to the terminal.`);
    finish(0, [`\n${folderNote}`, `\nGOOGLE_OAUTH_REFRESH_TOKEN=${token.refresh_token}`, save ? "\nSaved to .env.local." : "\nAdd it to .env.local (or run again with --save)."].join("\n"));
  } catch (err) {
    reply(false, String(err.message || err));
    finish(1, `Failed: ${err.message || err}`);
  }
});

let redirectUri = "";
server.listen(0, "127.0.0.1", () => {
  redirectUri = `http://127.0.0.1:${server.address().port}`;
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/drive",
    access_type: "offline",
    // always ask, so Google always returns a refresh token
    prompt: "consent",
    state,
  }).toString();
  console.log("Opening Google sign-in. If no browser opens, visit:\n\n" + auth.toString() + "\n");
  const open = process.platform === "win32" ? `start "" "${auth}"` : process.platform === "darwin" ? `open "${auth}"` : `xdg-open "${auth}"`;
  exec(open, () => {});
});

// give up after 10 minutes
const timer = setTimeout(() => finish(1, "Timed out waiting for Google. Run the command again."), 10 * 60 * 1000);

function finish(code, message) {
  clearTimeout(timer);
  (code ? console.error : console.log)(message);
  server.close(() => process.exit(code));
}

function saveToEnv(key, value) {
  const file = ".env.local";
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  const line = `${key}=${value}`;
  const pattern = new RegExp(`^#?\\s*${key}=.*$`, "m");
  writeFileSync(file, pattern.test(text) ? text.replace(pattern, line) : `${text.trimEnd()}\n${line}\n`);
}
