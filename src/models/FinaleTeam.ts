import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { RSVP_STATUSES, TEAM_STATUSES, type PaymentCheck, type RsvpStatus, type TeamStatus } from "@/content/finale";

// A team shortlisted (or waitlisted) for the offline finale, imported from the shortlist sheet,
// with its RSVP: who is coming, the payment proof, and the organisers' review.
// Separate from ShortlistedTeam (the round-1 results on /shortlisted), which has a different shape.

export interface IFinaleMember {
  name: string;
  role: "Lead" | "Member";
  phone: string;
  email: string;
  /** null until the leader has answered */
  attending: boolean | null;
}

export interface IScreenshot {
  driveFileId: string;
  name: string;
  mimeType: string;
  size: number;
  webViewLink?: string;
}

export interface IFinaleRsvp {
  status: RsvpStatus;
  submittedAt?: Date;
  submissions: number;
  attendeeCount?: number;
  amountDue?: number;
  payment?: {
    transactionId: string;
    payerName: string;
    payerUpi?: string;
    amountPaid: number;
    paidAt: Date;
    screenshot: IScreenshot;
  };
  note?: string;
  paymentCheck: PaymentCheck;
  paymentCheckedAt?: Date;
  paymentCheckedBy?: string;
  reviewedAt?: Date;
  reviewedBy?: string;
  /** shown to the team when an RSVP is rejected */
  reviewNote?: string;
}

export interface IFinaleHistory {
  at: Date;
  action: string;
  by?: string;
  note?: string;
}

export interface IFinaleTeam extends Document {
  _id: Types.ObjectId;
  code: string;
  status: TeamStatus;
  /** set when the status is changed on the desk, so a re-import doesn't undo it */
  statusOverride: boolean;
  track: string;
  teamName: string;
  members: IFinaleMember[];
  rsvp: IFinaleRsvp;
  history: IFinaleHistory[];
  createdAt: Date;
  updatedAt: Date;
}

const MemberSchema = new Schema<IFinaleMember>(
  {
    name: { type: String, required: true, trim: true },
    role: { type: String, enum: ["Lead", "Member"], default: "Member" },
    phone: { type: String, default: "" },
    email: { type: String, required: true, lowercase: true, trim: true },
    attending: { type: Boolean, default: null },
  },
  { _id: false },
);

const ScreenshotSchema = new Schema<IScreenshot>(
  {
    driveFileId: { type: String, required: true },
    name: String,
    mimeType: String,
    size: Number,
    webViewLink: String,
  },
  { _id: false },
);

const RsvpSchema = new Schema<IFinaleRsvp>(
  {
    status: { type: String, enum: RSVP_STATUSES, default: "not_started" },
    submittedAt: Date,
    submissions: { type: Number, default: 0 },
    attendeeCount: Number,
    amountDue: Number,
    payment: {
      type: new Schema(
        {
          transactionId: { type: String, required: true, uppercase: true, trim: true },
          payerName: { type: String, required: true, trim: true },
          payerUpi: { type: String, trim: true },
          amountPaid: { type: Number, required: true },
          paidAt: { type: Date, required: true },
          screenshot: { type: ScreenshotSchema, required: true },
        },
        { _id: false },
      ),
      default: undefined,
    },
    note: { type: String, trim: true },
    paymentCheck: { type: String, enum: ["unchecked", "verified", "mismatch"], default: "unchecked" },
    paymentCheckedAt: Date,
    paymentCheckedBy: String,
    reviewedAt: Date,
    reviewedBy: String,
    reviewNote: { type: String, trim: true },
  },
  { _id: false },
);

const FinaleTeamSchema = new Schema<IFinaleTeam>(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    status: { type: String, enum: TEAM_STATUSES, default: "Shortlisted" },
    statusOverride: { type: Boolean, default: false },
    track: { type: String, required: true, trim: true },
    teamName: { type: String, required: true, trim: true },
    members: { type: [MemberSchema], default: [] },
    rsvp: { type: RsvpSchema, default: () => ({}) },
    history: {
      type: [new Schema<IFinaleHistory>({ at: { type: Date, default: Date.now }, action: String, by: String, note: String }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true },
);

// a transaction ID can only prove one team's payment (checked in the RSVP route too, for a clear message)
FinaleTeamSchema.index({ "rsvp.payment.transactionId": 1 }, { unique: true, partialFilterExpression: { "rsvp.payment.transactionId": { $type: "string" } } });
FinaleTeamSchema.index({ "members.email": 1 });
FinaleTeamSchema.index({ "rsvp.status": 1, track: 1 });

// Prevent re-compilation of model in Next.js development
const FinaleTeam: Model<IFinaleTeam> = mongoose.models.FinaleTeam || mongoose.model<IFinaleTeam>("FinaleTeam", FinaleTeamSchema);

export default FinaleTeam;
