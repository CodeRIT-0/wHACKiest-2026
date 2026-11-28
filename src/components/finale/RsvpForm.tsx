"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, DownloadSimple, ImageSquare } from "@phosphor-icons/react";
import {
  FINALE_DATES,
  MAX_SCREENSHOT_MB,
  SCREENSHOT_TYPES,
  amountDue,
  checkScreenshot,
  formatInr,
  trackHue,
  trackTitle,
  validateRsvp,
  type FieldErrors,
  type RsvpDraft,
  type TeamView,
} from "@/content/finale";
import { Field, inputClass } from "@/components/register/form-ui";

// Step 3 of the RSVP: who's coming, the fee (QR for the team's track), and the payment proof.

const id = (key: string) => `rsvp-${key}`;

/** "now" as an IST datetime-local value */
const istNow = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 16);
const toIstInput = (iso: string) => new Date(new Date(iso).getTime() + 5.5 * 3600_000).toISOString().slice(0, 16);
const formatSize = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** big or unusual images (HEIC on an iPhone, a 12 MP photo) are redrawn as a smaller JPEG */
async function prepareScreenshot(file: File): Promise<File> {
  const fine = (SCREENSHOT_TYPES as readonly string[]).includes(file.type) && file.size <= MAX_SCREENSHOT_MB * 1024 * 1024;
  if (fine) return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("encode");
  return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
}

type Status = { kind: "idle" } | { kind: "preparing" } | { kind: "sending" } | { kind: "error"; message: string };

export default function RsvpForm({
  team,
  token,
  onCrewChange,
  onSubmitted,
  onExpired,
}: {
  team: TeamView;
  token: string;
  onCrewChange: (attending: string[]) => void;
  onSubmitted: (team: TeamView) => void;
  onExpired: (message: string) => void;
}) {
  const [draft, setDraft] = useState<RsvpDraft>(() => ({
    // every member attends; the server records the whole roster either way
    attending: team.members.map((m) => m.id),
    transactionId: team.rsvp.payment?.transactionId ?? "",
    payerName: team.rsvp.payment?.payerName ?? "",
    payerUpi: "",
    amountPaid: String(team.rsvp.payment?.amountPaid ?? ""),
    paidAt: team.rsvp.payment ? toIstInput(team.rsvp.payment.paidAt) : istNow(),
    note: "",
    agreed: false,
  }));
  const [file, setFile] = useState<File | null>(null);
  const payment = team.payment;
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [showAll, setShowAll] = useState(false);
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const honeypot = useRef<HTMLInputElement>(null);

  const fee = payment?.fee ?? { amount: 0, perMember: false };
  const due = amountDue(fee, draft.attending.length);
  const errors = useMemo(() => {
    const e = validateRsvp(draft, { rosterSize: team.members.length, amountDue: due });
    const shot = checkScreenshot(file);
    if (shot) e.screenshot = shot;
    return e;
  }, [draft, file, due, team.members.length]);
  const errorFor = (key: string) => serverErrors[key] ?? (showAll || touched.has(key) ? errors[key] : undefined);
  const touch = (key: string) => setTouched((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
  const update = <K extends keyof RsvpDraft>(key: K, value: RsvpDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setServerErrors({});
  };
  const inputProps = (key: string) => {
    const error = errorFor(key);
    return { id: id(key), "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id(key)}-error` : undefined, onBlur: () => touch(key) };
  };

  // the pass beside the form starts from the same ticks as the form
  useEffect(() => {
    onCrewChange(draft.attending);
    // the roster never changes on this form
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  const count = team.members.length;

  async function pickFile(picked: File | undefined) {
    if (!picked) return;
    touch("screenshot");
    setServerErrors({});
    setStatus({ kind: "preparing" });
    try {
      setFile(await prepareScreenshot(picked));
      setStatus({ kind: "idle" });
    } catch {
      setFile(null);
      setStatus({ kind: "idle" });
      setServerErrors({ screenshot: "We couldn't read that image. Take a screenshot (PNG or JPG) of the payment and upload that." });
    }
  }

  async function copyUpi() {
    if (!payment?.upiId) return;
    try {
      await navigator.clipboard.writeText(payment.upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* the ID is on screen to copy by hand */
    }
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (status.kind === "sending" || status.kind === "preparing") return;
    setShowAll(true);
    const first = Object.keys(errors)[0];
    if (first) {
      document.getElementById(id(first))?.focus();
      return;
    }
    setStatus({ kind: "sending" });
    const body = new FormData();
    body.set("attending", JSON.stringify(draft.attending));
    for (const key of ["transactionId", "payerName", "payerUpi", "amountPaid", "paidAt", "note"] as const) body.set(key, draft[key]);
    body.set("agreed", String(draft.agreed));
    body.set("website", honeypot.current?.value ?? "");
    body.set("screenshot", file!);
    try {
      const res = await fetch("/api/finale/rsvp", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body });
      const json = (await res.json().catch(() => ({ success: false, error: res.status === 413 ? `The screenshot is too large. Keep it under ${MAX_SCREENSHOT_MB} MB.` : undefined }))) as {
        success: boolean;
        team?: TeamView;
        error?: string;
        field?: string;
        expired?: boolean;
      };
      if (json.success && json.team) return onSubmitted(json.team);
      if (json.expired) return onExpired(json.error ?? "Your session ran out. Find your team again.");
      const message = json.error ?? "The RSVP didn't go through. Try again.";
      setStatus({ kind: "error", message });
      if (json.field) {
        setServerErrors({ [json.field]: message });
        document.getElementById(id(json.field))?.focus();
      }
    } catch {
      setStatus({ kind: "error", message: "We couldn't reach the server. Check your connection and try again; nothing was saved." });
    }
  }

  const busy = status.kind === "sending" || status.kind === "preparing";
  const hue = trackHue(team.track);
  /** a QR the site generated carries the exact amount; an organiser's own QR card doesn't */
  const generatedQr = Boolean(payment?.qr?.startsWith("data:"));

  return (
    <form noValidate onSubmit={submit} className="relative grid gap-10" aria-busy={busy}>
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Website <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      {/* who's coming: the whole team, always */}
      <div>
        <h3 className="text-lg font-bold uppercase tracking-[-0.01em]">Who&apos;s coming</h3>
        <p className="mt-1 text-sm text-muted">
          The whole team attends the finale in person on {FINALE_DATES}. Everyone below is confirmed with this RSVP.
        </p>
        <ul aria-label="Team members attending" className="mt-4 grid gap-2 sm:grid-cols-2">
          {team.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 border-2 border-ink bg-bg px-4 py-3 shadow-[4px_4px_0_var(--fg)]">
              <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center border-2 border-ink bg-accent text-[#050505]">
                <Check size={12} weight="bold" />
              </span>
              <span className="min-w-0 flex-1 truncate font-semibold">{m.name}</span>
              {m.role === "Lead" && <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">Lead</span>}
            </li>
          ))}
        </ul>
      </div>

      {/* the fee */}
      {payment && (
        <div className="border-2 border-ink bg-panel">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b-2 border-ink px-5 py-3">
            <h3 className="text-lg font-bold uppercase tracking-[-0.01em]">Pay the finale fee</h3>
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">
              {fee.perMember ? `${formatInr(fee.amount)} × ${count} ${count === 1 ? "person" : "people"}` : "One payment per team"}
            </p>
          </div>
          <div className="grid gap-6 p-5 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
            {payment.qr && (
              <div className="mx-auto w-fit sm:mx-0">
                <a
                  href={payment.qr}
                  target="_blank"
                  rel="noopener"
                  aria-label="Open the QR code full size"
                  className="block border-2 border-ink bg-[#fff9ec] focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace"
                  style={{ boxShadow: `6px 6px 0 ${hue}` }}
                >
                  {generatedQr ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a generated data URL
                    <img src={payment.qr} alt={`UPI QR code to pay ${formatInr(due)} to ${payment.payee}`} width={176} height={176} className="m-2.5 block size-[176px] [image-rendering:pixelated]" />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element -- the organiser's own QR card, shown as is
                    <img src={payment.qr} alt={`UPI QR code for ${payment.payee}${payment.upiId ? `, ${payment.upiId}` : ""}`} width={1152} height={1600} className="block h-auto w-[240px]" />
                  )}
                </a>
                <a
                  href={payment.qr}
                  download={`whackiest-finale-${team.track}-qr${generatedQr ? ".svg" : payment.qr.slice(payment.qr.lastIndexOf("."))}`}
                  className="mt-4 inline-flex items-center gap-1.5 border-2 border-ink bg-bg px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] hover:bg-accent focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace"
                >
                  <DownloadSimple size={13} weight="bold" /> Save QR
                </a>
              </div>
            )}
            <div className="min-w-0">
              <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-muted">Amount</p>
              <p className="display-wide mt-1 text-5xl leading-none">{formatInr(due)}</p>
              <p className="mt-4 text-sm">
                Pay to <strong>{payment.payee}</strong>, who collects the fee for {trackTitle(team.track)} teams.
              </p>
              {payment.upiId && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <code className="border border-line bg-bg px-2.5 py-1.5 font-mono text-sm">{payment.upiId}</code>
                  <button type="button" onClick={copyUpi} className="inline-flex items-center gap-1.5 border-2 border-ink bg-bg px-2.5 py-1 font-mono text-[11px] font-bold uppercase tracking-[0.12em] hover:bg-accent focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace">
                    {copied ? <Check size={13} weight="bold" /> : <Copy size={13} weight="bold" />}
                    {copied ? "Copied" : "Copy UPI ID"}
                  </button>
                </div>
              )}
              <ol className="mt-5 grid gap-1.5 text-sm text-muted">
                <li>1. Scan the code with any UPI app{payment.upiLink ? ", or tap “Open in a UPI app” on your phone" : ""}. Paying from this phone? Save the QR and scan it from your gallery.</li>
                <li>
                  2. Pay exactly <strong className="text-ink">{formatInr(due)}</strong>
                  {generatedQr ? "" : " (type the amount in yourself)"}.
                </li>
                <li>3. Screenshot the success screen with the transaction ID showing.</li>
              </ol>
              {payment.upiLink && (
                <a
                  href={payment.upiLink}
                  className="mt-5 inline-flex items-center gap-2 border-2 border-ink bg-ink px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.12em] text-bg shadow-[4px_4px_0_var(--accent)] hover:bg-accent hover:text-ink focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-trace sm:hidden"
                >
                  Open in a UPI app
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* the proof */}
      <div className="grid gap-5">
        <h3 className="text-lg font-bold uppercase tracking-[-0.01em]">Payment details</h3>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id={id("transactionId")} label="Transaction ID" hint="UTR / UPI ref. no." error={errorFor("transactionId")}>
            <input
              {...inputProps("transactionId")}
              value={draft.transactionId}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="432198765012"
              className={`${inputClass} font-mono uppercase`}
              onChange={(e) => update("transactionId", e.target.value)}
            />
          </Field>
          <Field id={id("amountPaid")} label="Amount paid (₹)" error={errorFor("amountPaid")}>
            <input {...inputProps("amountPaid")} inputMode="numeric" value={draft.amountPaid} placeholder={due ? String(due) : "500"} className={`${inputClass} font-mono`} onChange={(e) => update("amountPaid", e.target.value.replace(/[^\d.]/g, ""))} />
          </Field>
          <Field id={id("payerName")} label="Paid by" hint="Name on the account" error={errorFor("payerName")}>
            <input {...inputProps("payerName")} value={draft.payerName} autoComplete="name" placeholder="Full name" className={inputClass} onChange={(e) => update("payerName", e.target.value)} />
          </Field>
          <Field id={id("paidAt")} label="Paid at" hint="Date and time, IST" error={errorFor("paidAt")}>
            <input {...inputProps("paidAt")} type="datetime-local" value={draft.paidAt} max={istNow()} className={inputClass} onChange={(e) => update("paidAt", e.target.value)} />
          </Field>
          <div className="sm:col-span-2">
            <Field id={id("payerUpi")} label="Payer's UPI ID or phone" hint="Optional, helps us match it" error={errorFor("payerUpi")}>
              <input {...inputProps("payerUpi")} value={draft.payerUpi} autoComplete="off" spellCheck={false} placeholder="name@okbank" className={inputClass} onChange={(e) => update("payerUpi", e.target.value)} />
            </Field>
          </div>
        </div>

        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em]">Payment screenshot</p>
          <label
            htmlFor={id("screenshot")}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pickFile(e.dataTransfer.files[0]);
            }}
            className={`mt-2 flex cursor-pointer items-center gap-5 border-2 border-dashed p-5 transition-colors duration-150 has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-trace ${
              errorFor("screenshot") ? "border-[#b42318]" : "border-ink"
            } ${dragging ? "bg-accent/25" : "bg-panel hover:bg-accent/10"}`}
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- a local blob preview
              <img src={preview} alt="Your payment screenshot" className="h-28 w-20 shrink-0 border-2 border-ink object-cover object-top" />
            ) : (
              <span aria-hidden="true" className="grid h-28 w-20 shrink-0 place-items-center border-2 border-ink bg-bg">
                <ImageSquare size={28} />
              </span>
            )}
            <span className="min-w-0">
              {status.kind === "preparing" ? (
                <span className="block font-semibold">Preparing the image…</span>
              ) : file ? (
                <>
                  <span className="block truncate font-semibold">{file.name}</span>
                  <span className="mt-1 block font-mono text-[11px] uppercase tracking-[0.14em] text-muted">{formatSize(file.size)} · click to replace</span>
                </>
              ) : (
                <>
                  <span className="block font-semibold">Drop the screenshot here, or click to choose it</span>
                  <span className="mt-1 block text-sm text-muted">The success screen, with the amount and transaction ID visible. PNG, JPG or WebP; large photos are shrunk for you.</span>
                </>
              )}
            </span>
            <input
              id={id("screenshot")}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/heic,image/heif"
              className="sr-only"
              aria-invalid={errorFor("screenshot") ? true : undefined}
              aria-describedby={errorFor("screenshot") ? `${id("screenshot")}-error` : undefined}
              onChange={(e) => pickFile(e.target.files?.[0])}
            />
          </label>
          {errorFor("screenshot") && (
            <p id={`${id("screenshot")}-error`} className="mt-2 text-sm text-[#b42318]">
              {errorFor("screenshot")}
            </p>
          )}
        </div>

        <Field id={id("note")} label="Anything we should know?" hint="Optional" error={errorFor("note")}>
          <textarea {...inputProps("note")} rows={3} value={draft.note} maxLength={500} placeholder="Dietary needs, a late arrival, a change in the team…" className={`${inputClass} resize-y`} onChange={(e) => update("note", e.target.value)} />
        </Field>
      </div>

      <div>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            id={id("agreed")}
            type="checkbox"
            checked={draft.agreed}
            onChange={(e) => {
              update("agreed", e.target.checked);
              touch("agreed");
            }}
            aria-describedby={errorFor("agreed") ? `${id("agreed")}-error` : undefined}
            className="peer sr-only"
          />
          <span aria-hidden="true" className={`mt-0.5 grid size-5 shrink-0 place-items-center border-2 border-ink peer-focus-visible:outline peer-focus-visible:outline-[3px] peer-focus-visible:outline-offset-2 peer-focus-visible:outline-trace ${draft.agreed ? "bg-accent text-[#050505]" : "bg-bg"}`}>
            {draft.agreed && <Check size={12} weight="bold" />}
          </span>
          <span className="text-sm leading-6">
            I&apos;m the team leader. The whole team will attend in person with their college ID, and the payment details above are correct.
          </span>
        </label>
        {errorFor("agreed") && (
          <p id={`${id("agreed")}-error`} className="mt-2 pl-8 text-sm text-[#b42318]">
            {errorFor("agreed")}
          </p>
        )}
      </div>

      <div>
        {status.kind === "error" && (
          <p role="alert" className="mb-6 border-2 border-[#b42318] bg-[#b42318]/10 px-4 py-3 text-sm">
            {status.message}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !payment}
          className="group flex w-full items-center justify-between gap-6 border-2 border-ink bg-ink px-6 py-5 text-left text-bg shadow-[6px_6px_0_var(--accent)] transition-[background-color,color,translate,box-shadow] duration-150 hover:bg-accent hover:text-ink focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-4 focus-visible:outline-trace active:translate-x-[4px] active:translate-y-[4px] active:shadow-[2px_2px_0_var(--accent)] disabled:cursor-wait disabled:bg-accent disabled:text-ink"
        >
          <span className="font-mono text-sm font-bold uppercase tracking-[0.12em]">
            {status.kind === "sending" ? "Sending your RSVP…" : team.rsvp.status === "not_started" ? "Send RSVP" : "Send updated RSVP"}
          </span>
          <span aria-hidden="true" className={`text-2xl leading-none ${status.kind === "sending" ? "motion-safe:animate-pulse" : "transition-transform group-hover:translate-x-1"}`}>
            →
          </span>
        </button>
        <p className="mt-4 text-xs text-muted">Keep this tab open until it confirms. Uploading can take a few seconds on mobile data.</p>
      </div>
    </form>
  );
}
