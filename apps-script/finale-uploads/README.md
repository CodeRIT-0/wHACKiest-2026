# Finale payment screenshots (Google Apps Script)

The finale RSVP (`/rsvp-offline-finale`) saves each team's payment screenshot to a Drive folder
through this script, and the organisers' desk reads them back through it. It runs as the Google
account that deploys it: no Google Cloud project or OAuth client needed.

## Setup (once, ~5 minutes)

Do this signed in as the Google account that owns the screenshots folder (or can edit it).

1. Go to [script.google.com](https://script.google.com) → **New project**. Name it
   "wHACKiest finale uploads".
2. Replace everything in `Code.gs` with [`Code.gs`](./Code.gs) from this folder. `FOLDER_ID` is
   already set to the screenshots folder; change it if you use a different one.
3. In the function dropdown pick **setup** → **Run**. Approve the permissions prompt (on "Google
   hasn't verified this app", choose *Advanced → Go to project*).
   Open **Execution log**: copy the `GOOGLE_DRIVE_SCRIPT_SECRET=…` line.
4. **Deploy → New deployment → ⚙ → Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**

   Copy the web app URL (ends in `/exec`).
5. Add both to `.env.local` and to Vercel:
   ```
   GOOGLE_DRIVE_SCRIPT_URL=https://script.google.com/macros/s/.../exec
   GOOGLE_DRIVE_SCRIPT_SECRET=<from step 3>
   ```
6. On the desk (`/svsc/finale-ledger`) press **Test Drive connection**.

"Anyone" only means the URL is reachable without a Google sign-in; every request still needs the
secret, and downloads are limited to files in the screenshots folder.

## Changing the script later

Edit `Code.gs`, then **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. That keeps
the same URL. Running `setup` again keeps the existing secret.
