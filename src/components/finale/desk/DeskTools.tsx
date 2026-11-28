"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, FileCsv } from "@phosphor-icons/react";
import { deskButton, when } from "./ui";

// Below the team list: load the shortlist sheet, open/close RSVPs, publish the finalist page,
// and test the Google Drive connection.

export type DeskSettings = {
  rsvpOpen: boolean;
  deadline?: string;
  announcement: { published: boolean; scope: "approved" | "shortlisted" };
  updatedBy?: string;
};

type ImportResult = {
  applied: boolean;
  rows: number;
  teams: number;
  shortlisted?: number;
  waitlisted?: number;
  added?: string[];
  updated?: string[];
  unchanged?: number;
  notInSheet?: string[];
  errors: string[];
  warnings: string[];
};

type Flash = (f: { text: string; error?: boolean } | null) => void;

async function send<T>(url: string, method: string, body?: unknown): Promise<T & { success: boolean; error?: string; signedOut?: boolean }> {
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), cache: "no-store" });
    return await res.json();
  } catch {
    return { success: false, error: "Network error." } as T & { success: false; error: string };
  }
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-2 border-ink bg-bg p-5">
      <h2 className="border-b border-ink pb-3 text-lg font-bold uppercase tracking-[-0.01em]">{title}</h2>
      <div className="mt-4 grid gap-4 text-sm">{children}</div>
    </section>
  );
}

function Switch({ on, label, detail, disabled, onChange }: { on: boolean; label: string; detail: string; disabled?: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4">
      <span>
        <span className="block font-semibold">{label}</span>
        <span className="block text-xs text-muted">{detail}</span>
      </span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={`relative mt-0.5 h-6 w-11 shrink-0 border-2 border-ink transition-colors peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-trace ${on ? "bg-accent" : "bg-panel"}`}
      >
        <span className={`absolute top-0.5 size-4 border-2 border-ink bg-bg transition-[left] ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

export default function DeskTools({
  settings,
  onSettings,
  onImported,
  onFlash,
  onSignedOut,
}: {
  settings: DeskSettings;
  onSettings: (s: DeskSettings) => void;
  onImported: () => void;
  onFlash: Flash;
  onSignedOut: () => void;
}) {
  const [csv, setCsv] = useState<{ name: string; text: string } | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [drive, setDrive] = useState<{ ok: boolean; message: string } | null>(null);
  const [checkingDrive, setCheckingDrive] = useState(false);

  async function runImport(apply: boolean, text = csv?.text) {
    if (!text) return;
    setImporting(true);
    const json = await send<ImportResult>("/api/finale/desk/import", "POST", { csv: text, apply });
    setImporting(false);
    if (json.signedOut) return onSignedOut();
    if (!json.success) return onFlash({ text: json.error ?? "Import failed.", error: true });
    setPreview(json);
    if (json.applied) {
      onFlash({ text: `Imported: ${json.added?.length ?? 0} new, ${json.updated?.length ?? 0} updated, ${json.unchanged ?? 0} unchanged.` });
      onImported();
    }
  }

  async function pick(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    setCsv({ name: file.name, text });
    runImport(false, text);
  }

  async function save(change: { rsvpOpen?: boolean; announcement?: Partial<DeskSettings["announcement"]> }) {
    setSaving(true);
    const json = await send<{ settings: DeskSettings }>("/api/finale/desk/settings", "PATCH", change);
    setSaving(false);
    if (json.signedOut) return onSignedOut();
    if (!json.success) return onFlash({ text: json.error ?? "Couldn't save.", error: true });
    onSettings({ ...settings, ...json.settings });
  }

  async function checkDrive() {
    setCheckingDrive(true);
    const json = await send<{ drive?: { ok: boolean; message: string } }>("/api/finale/desk/session?check=drive", "GET");
    setCheckingDrive(false);
    setDrive(json.drive ?? { ok: false, message: json.error ?? "No answer." });
  }

  const blocked = Boolean(preview && preview.errors.length);

  return (
    <div className="grid gap-6 border-t-2 border-ink pt-10 lg:grid-cols-2">
      <Panel title="Import the shortlist">
        <p className="text-muted">
          In Excel or Google Sheets, save the shortlist as <strong className="text-ink">CSV</strong> with the headings Team No, Status, Track, Team Name, Member Name, Role, Phone, Email (one row per
          member). Teams are matched by Team No, so importing again only updates names, tracks and members. RSVPs, payments and decisions are never touched, and nothing is deleted.
        </p>
        <label className="flex cursor-pointer items-center gap-4 border-2 border-dashed border-ink bg-panel p-4 hover:bg-accent/10 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-trace">
          <FileCsv size={28} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block truncate font-semibold">{csv ? csv.name : "Choose the CSV file"}</span>
            <span className="block text-xs text-muted">{csv ? "Choose again to swap it" : "You'll see what changes before anything is saved"}</span>
          </span>
          <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>

        {importing && <p className="text-muted">Reading the sheet…</p>}
        {preview && !importing && (
          <div className="grid gap-3 border-2 border-ink p-4">
            <p className="font-semibold">
              {preview.applied ? "Saved." : "Preview."} {preview.rows} rows → {preview.teams} teams
              {preview.shortlisted !== undefined && ` (${preview.shortlisted} shortlisted, ${preview.waitlisted} waitlisted)`}
            </p>
            {preview.added && (
              <ul className="grid gap-1 font-mono text-xs">
                <li>New: {preview.added.length ? preview.added.join(", ") : "none"}</li>
                <li>Updated: {preview.updated?.length ? preview.updated.join(", ") : "none"}</li>
                <li>Unchanged: {preview.unchanged}</li>
                {preview.notInSheet && preview.notInSheet.length > 0 && <li>Not in this sheet (kept): {preview.notInSheet.join(", ")}</li>}
              </ul>
            )}
            {preview.errors.length > 0 && (
              <div className="border-l-4 border-[#b42318] pl-3">
                <p className="font-semibold text-[#b42318]">Fix these in the sheet first:</p>
                <ul className="mt-1 grid max-h-48 gap-0.5 overflow-y-auto text-xs">
                  {preview.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            {preview.warnings.length > 0 && (
              <ul className="grid gap-0.5 border-l-4 border-[#eabf48] pl-3 text-xs">
                {preview.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
            {!preview.applied && !blocked && (
              <button type="button" disabled={importing || !(preview.added?.length || preview.updated?.length)} onClick={() => runImport(true)} className={`${deskButton} w-fit bg-ink text-bg hover:text-ink`}>
                {preview.added?.length || preview.updated?.length ? `Save ${(preview.added?.length ?? 0) + (preview.updated?.length ?? 0)} changes` : "Already up to date"}
              </button>
            )}
          </div>
        )}
      </Panel>

      <div className="grid content-start gap-6">
        <Panel title="Switches">
          <Switch
            on={settings.rsvpOpen}
            disabled={saving}
            label="Accept RSVPs"
            detail={settings.deadline ? `Also closes on its own at ${when(settings.deadline)} IST (FINALE_RSVP_DEADLINE).` : "Teams can submit and update until you turn this off."}
            onChange={(v) => (v || confirm("Close RSVPs? Teams won't be able to submit or update.")) && save({ rsvpOpen: v })}
          />
          <Switch
            on={settings.announcement.published}
            disabled={saving}
            label="Publish the finalist page"
            detail="Shows the list on /Offline-Finale-shortlisted for everyone."
            onChange={(v) => (!v || confirm("Publish the finalist list publicly now?")) && save({ announcement: { published: v } })}
          />
          <fieldset className="grid gap-2">
            <legend className="font-semibold">The finalist page lists</legend>
            {(
              [
                ["approved", "Approved teams only", "Teams whose RSVP and payment you've approved. Use this for the final announcement."],
                ["shortlisted", "Every shortlisted team", "Everyone currently on the shortlist, whether or not they've paid."],
              ] as const
            ).map(([value, label, detail]) => (
              <label key={value} className="flex cursor-pointer items-start gap-3">
                <input type="radio" name="scope" checked={settings.announcement.scope === value} disabled={saving} onChange={() => save({ announcement: { scope: value } })} className="mt-1 accent-[#fd9c36]" />
                <span>
                  <span className="block">{label}</span>
                  <span className="block text-xs text-muted">{detail}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <Link href="/Offline-Finale-shortlisted" target="_blank" className={deskButton}>
              Finalist page <ArrowUpRight size={13} weight="bold" />
            </Link>
            <Link href="/rsvp-offline-finale" target="_blank" className={deskButton}>
              RSVP page <ArrowUpRight size={13} weight="bold" />
            </Link>
            {settings.updatedBy && <span className="text-xs text-muted">Last changed by {settings.updatedBy}</span>}
          </div>
        </Panel>

        <Panel title="Google Drive">
          <p className="text-muted">Screenshots upload to the private Drive folder in GOOGLE_DRIVE_FOLDER_ID. Test the connection before RSVPs open.</p>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={checkDrive} disabled={checkingDrive} className={deskButton}>
              {checkingDrive ? "Testing…" : "Test Drive connection"}
            </button>
            {drive && <span className={drive.ok ? "text-[#2f7a4a]" : "text-[#b42318]"}>{drive.message}</span>}
          </div>
        </Panel>
      </div>
    </div>
  );
}
