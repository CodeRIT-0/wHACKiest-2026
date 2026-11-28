// Loads the offline-finale shortlist into MongoDB from the command line.
//
//   npm run finale:import -- path/to/shortlisted_team_details.csv           (preview only)
//   npm run finale:import -- path/to/shortlisted_team_details.csv --apply   (write)
//
// Reads MONGODB_URI from .env.local / .env. Uses the same sheet reader and merge rules as the
// desk's Import panel (src/lib/finale/roster.ts): teams are matched by Team No, RSVPs and reviews
// are never touched, nothing is deleted. Safe to run again after editing the sheet.

import { readFileSync } from "node:fs";
import mongoose from "mongoose";
import { planImport, readRoster } from "../src/lib/finale/roster.ts";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const apply = args.includes("--apply");

if (!file) {
  console.error("Usage: npm run finale:import -- <file.csv> [--apply]");
  process.exit(1);
}

const roster = readRoster(readFileSync(file, "utf8"));
console.log(`Read ${roster.rows} rows → ${roster.teams.length} teams (${roster.teams.filter((t) => t.status === "Shortlisted").length} shortlisted, ${roster.teams.filter((t) => t.status === "Waitlisted").length} waitlisted).`);
for (const w of roster.warnings) console.warn(`  warning: ${w}`);
if (roster.errors.length) {
  for (const e of roster.errors) console.error(`  error: ${e}`);
  console.error("Fix the sheet and run again. Nothing was written.");
  process.exit(1);
}

const uri = (process.env.MONGODB_URI || process.env.MONGODB_URL || "").replace(/^["']|["']$/g, "").trim();
if (!uri) {
  console.error("MONGODB_URI is not set (add it to .env.local).");
  process.exit(1);
}

await mongoose.connect(uri);
try {
  // the same collection the FinaleTeam model uses
  const collection = mongoose.connection.collection("finaleteams");
  const existing = await collection.find({}, { projection: { code: 1, status: 1, statusOverride: 1, track: 1, teamName: 1, members: 1 } }).toArray();
  const plan = planImport(roster.teams, existing);

  console.log(`New: ${plan.added.length}${plan.added.length ? ` (${plan.added.join(", ")})` : ""}`);
  console.log(`Updated: ${plan.updated.length}${plan.updated.length ? ` (${plan.updated.join(", ")})` : ""}`);
  console.log(`Unchanged: ${plan.unchanged}`);
  if (plan.notInSheet.length) console.log(`In the database but not in this sheet (left alone): ${plan.notInSheet.join(", ")}`);

  if (!apply) {
    console.log("\nPreview only. Run again with --apply to write these changes.");
  } else if (plan.ops.length) {
    await collection.bulkWrite(plan.ops, { ordered: false });
    // the unique index on Team No, in case the site hasn't created it yet
    await collection.createIndex({ code: 1 }, { unique: true });
    console.log(`\nDone: ${plan.ops.length} change${plan.ops.length === 1 ? "" : "s"} written.`);
  } else {
    console.log("\nNothing to change.");
  }
} finally {
  await mongoose.disconnect();
}
