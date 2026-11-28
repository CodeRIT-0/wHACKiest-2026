// Reads the shortlist sheet (exported from Excel / Google Sheets as CSV) into teams, and works
// out what an import changes. No imports and no path aliases on purpose: the organisers' desk
// (/api/finale/desk/import) and the command-line importer (scripts/import-finale-teams.mjs) both
// run this file, the second one straight through Node.

export const normalisePhone = (value: string) => value.replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");
export const normaliseEmail = (value: string) => value.trim().toLowerCase();

export type RosterMember = { name: string; role: "Lead" | "Member"; phone: string; email: string };
export type RosterTeam = { code: string; status: "Shortlisted" | "Waitlisted"; track: string; teamName: string; members: RosterMember[] };
export type RosterResult = { teams: RosterTeam[]; errors: string[]; warnings: string[]; rows: number };

/** RFC 4180 CSV: quoted fields, "" escapes, commas and line breaks inside quotes, CRLF, a BOM */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === "") quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ""));
}

// the headings we accept for each column, compared lower-case with spaces and punctuation removed
const COLUMNS = {
  code: ["teamno", "teamnumber", "teamid", "teamcode", "code", "sno"],
  status: ["status", "result"],
  track: ["track", "trackcode"],
  teamName: ["teamname", "team"],
  name: ["membername", "name", "participantname", "fullname"],
  role: ["role", "position"],
  phone: ["phone", "phonenumber", "contact", "contactnumber", "mobile", "mobilenumber"],
  email: ["email", "emailid", "emailaddress", "mail"],
} as const;
type Column = keyof typeof COLUMNS;

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TRACK = /^T-?([1-4])$/i;

export function readRoster(text: string): RosterResult {
  const table = parseCsv(text);
  const errors: string[] = [];
  const warnings: string[] = [];
  if (table.length < 2) return { teams: [], errors: ["The file has no rows under the heading row."], warnings, rows: 0 };

  const header = table[0].map(key);
  const col = {} as Record<Column, number>;
  for (const name of Object.keys(COLUMNS) as Column[]) {
    col[name] = header.findIndex((h) => (COLUMNS[name] as readonly string[]).includes(h));
  }
  const missing = (Object.keys(col) as Column[]).filter((c) => col[c] === -1);
  if (missing.length) {
    return {
      teams: [],
      errors: [`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Expected headings: Team No, Status, Track, Team Name, Member Name, Role, Phone, Email.`],
      warnings,
      rows: table.length - 1,
    };
  }

  const byCode = new Map<string, RosterTeam>();
  table.slice(1).forEach((cells, i) => {
    const line = i + 2;
    const cell = (c: Column) => (cells[col[c]] ?? "").trim();
    const code = cell("code").toUpperCase().replace(/\s+/g, "");
    if (!code) return void errors.push(`Row ${line}: no team number.`);

    const statusText = cell("status").toLowerCase();
    const status = statusText.startsWith("short") ? "Shortlisted" : statusText.startsWith("wait") ? "Waitlisted" : null;
    if (!status) errors.push(`Row ${line}: status "${cell("status")}" should be Shortlisted or Waitlisted.`);

    const trackMatch = TRACK.exec(cell("track").replace(/\s+/g, ""));
    if (!trackMatch) errors.push(`Row ${line}: track "${cell("track")}" should be T-1, T-2, T-3 or T-4.`);
    const track = trackMatch ? `T-${trackMatch[1]}` : "";

    const teamName = cell("teamName");
    if (!teamName) errors.push(`Row ${line}: no team name.`);

    const name = cell("name").replace(/\s+/g, " ");
    if (!name) errors.push(`Row ${line}: no member name.`);

    const email = normaliseEmail(cell("email"));
    if (!EMAIL.test(email)) errors.push(`Row ${line}: "${cell("email")}" isn't a valid email.`);

    const phone = normalisePhone(cell("phone"));
    if (phone.length !== 10) warnings.push(`Row ${line}: ${name || "member"}'s phone "${cell("phone")}" isn't 10 digits. Imported as is.`);

    const role = /lead/i.test(cell("role")) ? "Lead" : "Member";

    let team = byCode.get(code);
    if (!team) {
      team = { code, status: status ?? "Shortlisted", track, teamName, members: [] };
      byCode.set(code, team);
    } else {
      if (teamName && key(team.teamName) !== key(teamName)) errors.push(`Row ${line}: ${code} is "${team.teamName}" above but "${teamName}" here.`);
      if (track && team.track !== track) errors.push(`Row ${line}: ${code} is in ${team.track} above but ${track} here.`);
      if (status && team.status !== status) errors.push(`Row ${line}: ${code} is ${team.status} above but ${status} here.`);
    }
    if (team.members.some((m) => m.email === email)) errors.push(`Row ${line}: ${email} appears twice in ${code}.`);
    team.members.push({ name, role, phone, email });
  });

  const teams = [...byCode.values()];
  for (const team of teams) {
    const leads = team.members.filter((m) => m.role === "Lead");
    if (leads.length === 0) errors.push(`${team.code} (${team.teamName}) has no member with the role Lead.`);
    if (leads.length > 1) errors.push(`${team.code} (${team.teamName}) has ${leads.length} leads; it needs exactly one.`);
    if (team.members.length > 4) warnings.push(`${team.code} (${team.teamName}) has ${team.members.length} members; teams are 2–4.`);
    // the lead first, then everyone in sheet order
    team.members.sort((a, b) => (a.role === b.role ? 0 : a.role === "Lead" ? -1 : 1));
  }

  // a person can only be in one team
  const owner = new Map<string, string>();
  for (const team of teams)
    for (const m of team.members) {
      const other = owner.get(m.email);
      if (other && other !== team.code) errors.push(`${m.email} is in both ${other} and ${team.code}.`);
      owner.set(m.email, team.code);
    }

  return { teams, errors, warnings, rows: table.length - 1 };
}

// ---------- applying an import ----------

export type StoredMember = RosterMember & { attending: boolean | null };
export type StoredTeam = { _id: unknown; code: string; status: string; statusOverride?: boolean; track: string; teamName: string; members: StoredMember[] };

/** keeps each person's attendance answer across re-imports (matched by email, then by name) */
export function mergeMembers(incoming: RosterMember[], stored: StoredMember[]): StoredMember[] {
  return incoming.map((m) => {
    const prev = stored.find((s) => s.email === m.email) ?? stored.find((s) => key(s.name) === key(m.name));
    return { ...m, attending: prev ? prev.attending : null };
  });
}

/** a brand-new team document; matches the defaults in src/models/FinaleTeam.ts */
export function newTeamDocument(team: RosterTeam, now: Date) {
  return {
    ...team,
    statusOverride: false,
    members: team.members.map((m) => ({ ...m, attending: null })),
    rsvp: { status: "not_started", paymentCheck: "unchecked", submissions: 0 },
    history: [{ at: now, action: "imported", by: "import" }],
    createdAt: now,
    updatedAt: now,
  };
}

const sameMembers = (a: StoredMember[], b: StoredMember[]) =>
  a.length === b.length && a.every((m, i) => m.name === b[i].name && m.role === b[i].role && m.phone === b[i].phone && m.email === b[i].email);

export type ImportPlan = {
  ops: Array<{ insertOne: { document: Record<string, unknown> } } | { updateOne: { filter: Record<string, unknown>; update: Record<string, unknown> } }>;
  added: string[];
  updated: string[];
  unchanged: number;
  /** in the database but not in the sheet: left alone, listed so the organisers can decide */
  notInSheet: string[];
};

export function planImport(teams: RosterTeam[], existing: StoredTeam[], now = new Date()): ImportPlan {
  const plan: ImportPlan = { ops: [], added: [], updated: [], unchanged: 0, notInSheet: [] };
  const byCode = new Map(existing.map((t) => [t.code, t]));
  for (const team of teams) {
    const prev = byCode.get(team.code);
    if (!prev) {
      plan.ops.push({ insertOne: { document: newTeamDocument(team, now) } });
      plan.added.push(team.code);
      continue;
    }
    const members = mergeMembers(team.members, prev.members ?? []);
    const set: Record<string, unknown> = {};
    if (prev.teamName !== team.teamName) set.teamName = team.teamName;
    if (prev.track !== team.track) set.track = team.track;
    // a status changed on the desk (someone promoted off the waitlist) wins over the sheet
    if (!prev.statusOverride && prev.status !== team.status) set.status = team.status;
    if (!sameMembers(members, prev.members ?? [])) set.members = members;
    if (Object.keys(set).length === 0) {
      plan.unchanged++;
      continue;
    }
    plan.ops.push({
      updateOne: {
        filter: { _id: prev._id },
        update: { $set: { ...set, updatedAt: now }, $push: { history: { at: now, action: "re-imported", by: "import", note: `Changed: ${Object.keys(set).join(", ")}` } } },
      },
    });
    plan.updated.push(team.code);
  }
  const inSheet = new Set(teams.map((t) => t.code));
  plan.notInSheet = existing.filter((t) => !inSheet.has(t.code)).map((t) => t.code);
  return plan;
}
