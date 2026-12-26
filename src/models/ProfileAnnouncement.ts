import { Schema, model, Document, Types } from 'mongoose';
import { TEMPLATE_KEYS, type AnnouncementData, type TemplateKey } from '../modules/announcements/templates';

/** Published / draft / scheduled smart profile announcement owned by a stylist. */
export type AnnouncementState = 'draft' | 'live' | 'off' | 'applied';

export interface IProfileAnnouncement extends Document {
  _id: Types.ObjectId;
  stylistId: Types.ObjectId;
  templateKey: TemplateKey;
  data: AnnouncementData;
  title: string;
  body: string;
  /** Independent flags: editing template fields never overwrites manually written copy. */
  manualTitle: boolean;
  manualBody: boolean;
  /** Derived from template icon (or custom icon symbol). */
  icon: string;
  color: string;
  /** Whether this announcement should be pinned when effective. */
  pin: boolean;
  /** Server UTC instant when this version becomes public (null = published now). */
  publishAt: Date | null;
  /** Server UTC instant when display ends (template-derived or explicit). */
  expiresAt: Date | null;
  /** 'live' = published/scheduled, 'draft' = incomplete/publishable work in progress. */
  state: AnnouncementState;
  /** When set, this scheduled revision replaces the referenced live announcement once due. */
  revisionOf: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const profileAnnouncementSchema = new Schema<IProfileAnnouncement>(
  {
    stylistId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    templateKey: { type: String, required: true, enum: TEMPLATE_KEYS },
    data: { type: Schema.Types.Mixed, default: {} },
    title: { type: String, default: '', maxlength: 60 },
    body: { type: String, default: '', maxlength: 1000 },
    manualTitle: { type: Boolean, default: false },
    manualBody: { type: Boolean, default: false },
    icon: { type: String, default: 'megaphone' },
    color: { type: String, default: '#2dd4bf' },
    pin: { type: Boolean, default: false, index: true },
    publishAt: { type: Date, default: null, index: true },
    expiresAt: { type: Date, default: null, index: true },
    state: { type: String, enum: ['draft', 'live', 'off', 'applied'], default: 'draft', index: true },
    revisionOf: { type: Schema.Types.ObjectId, ref: 'ProfileAnnouncement', default: null, index: true },
  },
  { timestamps: true },
);

profileAnnouncementSchema.index({ stylistId: 1, state: 1, publishAt: -1, _id: -1 });
profileAnnouncementSchema.index({ stylistId: 1, revisionOf: 1 });

export const ProfileAnnouncement = model<IProfileAnnouncement>(
  'ProfileAnnouncement',
  profileAnnouncementSchema,
);
