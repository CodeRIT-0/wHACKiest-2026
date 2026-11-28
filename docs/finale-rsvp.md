# Offline finale RSVP + payment verification

Three routes:

| Route | Who | What |
| --- | --- | --- |
| `/rsvp-offline-finale` | Shortlisted team leaders | Find the team, prove they're the leader, tick who's coming, pay the track's UPI QR, upload proof |
| `/svsc/finale-ledger` | Organisers (password) | Numbers, every team's RSVP + screenshot, verify payments, approve / reject, import, switches, CSV export |
| `/Offline-Finale-shortlisted` | Everyone | The finalist list, once published from the desk |

`/rsvp-offline-finale` and the desk are `noindex` and not linked from the site. Share the RSVP link
with teams by email / WhatsApp. The desk is protected by its password, not by its URL.

## 1. Environment variables

Add these to `.env.local` and to Vercel → Project → Settings → Environment Variables. The
existing `MONGODB_URI` is reused.

```bash
# --- required ---------------------------------------------------------------
MONGODB_URI=mongodb+srv://...                 # already used by the site

# signs RSVP tokens and desk sessions. 32+ random characters:
#   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
FINALE_SECRET=

# the desk password (share only with the organisers who verify payments)
FINALE_ADMIN_PASSWORD=

# the finale fee in rupees, and whether it's per team or per attending member
FINALE_FEE_AMOUNT=500
FINALE_FEE_BASIS=team                         # team | member

# --- payment, per track (optional) -----------------------------------------
# Each track already pays a named organiser, set in src/lib/finale/config.ts (TRACK_PAYEES):
#   T-1 Make MCP Matter     Mishka Tiwari    mishkatiwari2210@okaxis   public/assets/finale/qr-track-1.jpeg
#   T-2 Beyond the Browser  Kamal Karteek U  9108055864@ptsbi          public/assets/finale/qr-track-2.jpeg
#   T-3 Know Thyself        Samrudh P        samrudhprakash3084@oksbi  public/assets/finale/qr-track-3.jpeg
#   T-4 UnlockED            Atharv Dixit     atharvdixit06@okhdfcbank  public/assets/finale/qr-track-4.jpeg
# The page shows that QR card; the UPI ID also powers "Open in a UPI app" on phones, which
# pre-fills the exact amount and the team number. To change a track without a code change, set
# any of these (they win over the built-in values, field by field):
# FINALE_PAYMENT_T1_UPI_ID=
# FINALE_PAYMENT_T1_PAYEE_NAME=
# FINALE_PAYMENT_T1_QR_URL=                   # /assets/... or https://..., or "generate" for a
#                                             # QR drawn from the UPI ID with the amount built in
# ...and the same for T2, T3, T4

# --- Google Drive (payment screenshots) -------------------------------------
# EITHER the Apps Script web app (recommended: no Google Cloud account needed), see
# apps-script/finale-uploads/README.md. The folder ID lives in the script.
GOOGLE_DRIVE_SCRIPT_URL=https://script.google.com/macros/s/.../exec
GOOGLE_DRIVE_SCRIPT_SECRET=

# ... OR call the Drive API directly (needs a Google Cloud project):
# GOOGLE_DRIVE_FOLDER_ID=                     # drive.google.com/drive/folders/<THIS_PART>
# a service account (folder must be in a Shared Drive) ...
# GOOGLE_SERVICE_ACCOUNT_EMAIL=
# GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY=
# ... or a Google account's OAuth refresh token (npm run finale:drive-auth)
# GOOGLE_OAUTH_CLIENT_ID=
# GOOGLE_OAUTH_CLIENT_SECRET=
# GOOGLE_OAUTH_REFRESH_TOKEN=

# --- optional ---------------------------------------------------------------
FINALE_RSVP_DEADLINE=2026-11-30T23:59:00+05:30  # RSVPs close on their own after this
```

The desk shows a **Setup still needed** box listing anything missing, and has a **Test Drive
connection** button.

### Google Drive: which option?

Screenshots are saved privately in one Drive folder and never shared publicly; the desk streams them
back through a signed-in route.

**Apps Script web app (recommended, no Google Cloud account)**: follow
[`apps-script/finale-uploads/README.md`](../apps-script/finale-uploads/README.md). It runs as the
folder owner's Google account; set `GOOGLE_DRIVE_SCRIPT_URL` and `GOOGLE_DRIVE_SCRIPT_SECRET`. When
these are set, the options below are ignored.

**Folder in a Shared Drive → service account (recommended)**
1. Google Cloud Console → create (or pick) a project → enable the **Google Drive API**.
2. IAM & Admin → Service Accounts → create one → Keys → Add key → JSON.
3. Copy `client_email` → `GOOGLE_SERVICE_ACCOUNT_EMAIL` and `private_key` →
   `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` (paste it as is, with the `\n`s).
4. In the Shared Drive, add that email as a member with the **Content manager** role.

Service accounts have no storage of their own, so they **cannot** upload into a folder in someone's
personal My Drive (Google answers "storage quota exceeded"). Use the next option for that.

**Folder in a personal My Drive → OAuth refresh token**
1. [Google Cloud Console](https://console.cloud.google.com/) → create a project → *APIs & Services →
   Library* → enable the **Google Drive API**.
2. *APIs & Services → OAuth consent screen* → External → fill in the app name and emails → add the
   folder owner's Google account under **Test users**.
3. *APIs & Services → Credentials → Create credentials → OAuth client ID* → type **Desktop app**.
   Copy the client ID and secret into `.env.local` as `GOOGLE_OAUTH_CLIENT_ID` and
   `GOOGLE_OAUTH_CLIENT_SECRET`.
4. Run `npm run finale:drive-auth -- --save`. Your browser opens Google's sign-in: sign in as the
   **folder's owner** (or an editor) and allow access. The script checks it can add files to the
   folder and writes `GOOGLE_OAUTH_REFRESH_TOKEN` into `.env.local`.
5. Copy the three `GOOGLE_OAUTH_*` values into Vercel.

While the consent screen is in *Testing*, Google expires the refresh token after 7 days: run step 4
again (and update Vercel) if uploads stop. *Publish app* on the consent screen to keep it for good
(Google shows an "unverified app" notice during sign-in, which is fine for your own account).

## 2. Importing the shortlist (Excel → database)

The sheet needs one row per **member** with these headings (order doesn't matter, extra columns
are ignored):

`Team No, Status, Track, Team Name, Member Name, Role, Phone, Email`

- **Team No**: `S1`, `S2` … for shortlisted, `W1` … for the waitlist. This is the key; never reuse one.
- **Status**: `Shortlisted` or `Waitlisted`.
- **Track**: `T-1` … `T-4`.
- **Role**: exactly one `Lead` per team. The lead's email/phone is what unlocks the RSVP.
- **Phone**: `+91 98…`, `098…` or `98…` all work.

In Excel: *File → Save As → CSV UTF-8 (Comma delimited)*. In Google Sheets: *File → Download → CSV*.

**From the desk** (easiest): Tools → *Import the shortlist* → choose the CSV. You first get a preview
(new / updated / unchanged teams, problems per row); nothing is written until you press **Save**.

**From the command line** (first load, or scripted):

```bash
npm run finale:import -- path/to/shortlisted_team_details.csv           # preview
npm run finale:import -- path/to/shortlisted_team_details.csv --apply   # write
```

Both use the same rules (`src/lib/finale/roster.ts`):

- Teams are matched by **Team No**. Importing again updates team names, tracks and members.
- RSVPs, attendance answers, payments, screenshots and decisions are **never** touched.
- A status changed on the desk (e.g. W3 promoted to Shortlisted) is kept over the sheet's.
- Nothing is deleted. Teams in the database but not in the sheet are listed so you can withdraw
  them on the desk.
- Any row error (missing lead, unknown track, an email in two teams…) blocks the whole import.
  Phones that aren't 10 digits are imported with a warning.

The sheet holds participants' personal data: keep it out of the git repository.

## 3. How a team RSVPs

1. **Find**: the leader searches by team name, leader name, or any member's email or phone. Results
   show only the team number, name, track, the leader's first name + initial, and a masked hint
   (`k••••••i@gmail.com · •••••• 3244`). No contact details are ever sent to the browser.
2. **Verify**: the leader types the email **or** phone the lead registered with. A match gives the
   browser a signed 2-hour token (kept in that tab's sessionStorage). Wrong answers are rate-limited.
   Waitlisted and withdrawn teams see a notice instead of the form.
3. **Confirm & pay**: tick who's attending (at least 2), pay the track's QR (amount and team number
   are baked into generated QRs), then enter the transaction ID / UTR, amount, payer name, time paid,
   optional payer UPI and note, and upload the screenshot. Large or HEIC images are shrunk to JPEG
   in the browser; the server re-checks the image's real type and size, rejects a transaction ID
   already used by another team, uploads the image to Drive and records it as **Pending
   verification**.
4. The leader can update the RSVP until it's approved. A rejected RSVP shows the organisers'
   reason and opens the form again. Once approved, the pass is stamped and the form locks.

## 4. Verifying on the desk

1. Sign in at `/svsc/finale-ledger` with `FINALE_ADMIN_PASSWORD` and your name (your name is
   recorded on every decision; sessions last 12 hours).
2. Filter **Pending** (or **Flagged**: duplicate transaction IDs, underpayments, payments marked
   not found). Open a team: members with phone/email, payment details, the screenshot (click for
   full size, or open it in Drive).
3. **Payment check** → *Received* once the transaction ID and amount show up in the account
   statement (or *Not found*).
4. **Decision** → *Approve RSVP* (only after the payment is marked received) or *Reject…* with a
   reason the team will read. *Reopen* undoes a decision. Every action lands in the team's history.
5. **Export CSV** gives one row per member (attendance, contacts, payment, decision) for check-in
   and accounts.

**Switches**: *Accept RSVPs* closes the form instantly (`FINALE_RSVP_DEADLINE` also closes it
automatically). *Publish the finalist page* puts the list on `/Offline-Finale-shortlisted`, showing
either **approved teams only** (the final announcement) or **every shortlisted team**.

## Code map

- `src/content/finale.ts`: rules shared by browser and server (validation, tracks, fee maths)
- `src/lib/finale/`: roster import, config/env, tokens, desk auth, Drive client, views (what each audience sees)
- `src/models/FinaleTeam.ts`, `src/models/FinaleSettings.ts`
- `src/app/api/finale/`: public `search`, `verify`, `team`, `rsvp`, `announced`; organisers' `desk/*`
- `src/components/finale/`: the RSVP flow, finale pass, finalist list, and the desk
