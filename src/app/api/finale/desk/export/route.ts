import type { NextRequest } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import FinaleTeam from "@/models/FinaleTeam";
import { RSVP_LABEL, trackTitle } from "@/content/finale";
import { deskGuard } from "@/lib/finale/guards";
import { crash } from "@/lib/finale/http";

// a leading = + - @ makes spreadsheets run the cell as a formula; prefix those with a quote
const cell = (v: unknown) => {
  const s = v === undefined || v === null ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

const HEADER = ["Team No", "Team Name", "Track", "Team Status", "RSVP", "Payment Check", "Member Name", "Role", "Attending", "Phone", "Email", "Transaction ID", "Amount Paid", "Amount Due", "Paid At", "Payer", "Submitted At", "Reviewed By", "Review Note"];

// GET /api/finale/desk/export - desk: one row per member, for check-in lists and accounts
export async function GET(request: NextRequest) {
  try {
    const guard = deskGuard(request);
    if (guard.error) return guard.error;
    await connectToDatabase();
    const teams = await FinaleTeam.find({}).lean();
    const order = (c: string) => (c.startsWith("S") ? 0 : 1) * 10_000 + (Number(c.replace(/\D/g, "")) || 0);
    teams.sort((a, b) => order(a.code) - order(b.code));

    const ist = (d?: Date) => (d ? new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) : "");
    const lines = [HEADER.map(cell).join(",")];
    for (const t of teams) {
      const p = t.rsvp?.payment;
      for (const m of t.members) {
        lines.push(
          [
            t.code,
            t.teamName,
            `${t.track} ${trackTitle(t.track)}`,
            t.status,
            RSVP_LABEL[t.rsvp?.status ?? "not_started"],
            t.rsvp?.paymentCheck ?? "unchecked",
            m.name,
            m.role,
            m.attending === null || m.attending === undefined ? "" : m.attending ? "Yes" : "No",
            m.phone,
            m.email,
            p?.transactionId,
            p?.amountPaid,
            t.rsvp?.amountDue,
            ist(p?.paidAt),
            p?.payerName,
            ist(t.rsvp?.submittedAt),
            t.rsvp?.reviewedBy,
            t.rsvp?.reviewNote,
          ]
            .map(cell)
            .join(","),
        );
      }
    }
    const date = new Date().toISOString().slice(0, 10);
    // the BOM makes Excel read the file as UTF-8 (names with accents, the rupee sign)
    return new Response(`﻿${lines.join("\r\n")}`, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="whackiest-finale-rsvps-${date}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return crash(err, "desk export");
  }
}
