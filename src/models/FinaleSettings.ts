import mongoose, { Schema, type Document, type Model } from "mongoose";

// One document of switches the organisers flip from the desk: whether RSVPs are accepted, and
// what the public /Offline-Finale-shortlisted page shows.

export type AnnouncementScope = "approved" | "shortlisted";

export interface IFinaleSettings extends Document {
  key: "finale";
  rsvpOpen: boolean;
  announcement: { published: boolean; scope: AnnouncementScope; publishedAt?: Date };
  updatedBy?: string;
  updatedAt: Date;
}

const FinaleSettingsSchema = new Schema<IFinaleSettings>(
  {
    key: { type: String, default: "finale", unique: true },
    rsvpOpen: { type: Boolean, default: true },
    announcement: {
      published: { type: Boolean, default: false },
      scope: { type: String, enum: ["approved", "shortlisted"], default: "approved" },
      publishedAt: Date,
    },
    updatedBy: String,
  },
  { timestamps: true },
);

const FinaleSettings: Model<IFinaleSettings> = mongoose.models.FinaleSettings || mongoose.model<IFinaleSettings>("FinaleSettings", FinaleSettingsSchema);

export async function getFinaleSettings() {
  return FinaleSettings.findOneAndUpdate({ key: "finale" }, { $setOnInsert: { key: "finale" } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }).lean();
}

export default FinaleSettings;
