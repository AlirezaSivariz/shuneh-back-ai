import { Types } from 'mongoose';
import { AppError } from '../../utils/AppError';
import { ProfileAnnouncement, type IProfileAnnouncement } from '../../models/ProfileAnnouncement';
import { StylistService } from '../../models/StylistService';
import { Service } from '../../models/Service';
import {
  autoExpiresAt,
  generateCopy,
  ICON_OPTIONS,
  initialData,
  isTemplateKey,
  TEMPLATES,
  type AnnouncementData,
  type TemplateKey,
} from './templates';

export type AnnouncementStatus = 'draft' | 'active' | 'scheduled' | 'off' | 'expired';
export const ANNOUNCEMENT_STATUSES: AnnouncementStatus[] = [
  'draft', 'active', 'scheduled', 'off', 'expired',
];

export interface AnnouncementInput {
  templateKey: TemplateKey;
  data: AnnouncementData;
  title: string;
  body: string;
  manualTitle: boolean;
  manualBody: boolean;
  pin: boolean;
  publishAt?: string | null;
  expiresAt?: string | null;
  state: 'draft' | 'live';
  revisionOf?: string | null;
}

export interface OwnerAnnouncementDTO {
  id: string;
  templateKey: TemplateKey;
  templateTitle: string;
  icon: string;
  color: string;
  data: AnnouncementData;
  title: string;
  body: string;
  autoTitle: string;
  autoBody: string;
  manualTitle: boolean;
  manualBody: boolean;
  pin: boolean;
  publishAt: string | null;
  expiresAt: string | null;
  autoExpiresAt: string | null;
  state: 'draft' | 'live' | 'off';
  status: AnnouncementStatus;
  revisionOf: string | null;
  /** True when this pin is currently the effective public pin. */
  effectivePin: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Explicit public whitelist: never leaks private fields, draft data or revision links. */
export interface PublicAnnouncementDTO {
  id: string;
  templateKey: TemplateKey;
  icon: string;
  color: string;
  title: string;
  body: string;
  pin: boolean;
  publishAt: string | null;
  expiresAt: string | null;
  eventDate: string | null;
  eventStart: string | null;
  eventEnd: string | null;
  place: string | null;
}

type Doc = IProfileAnnouncement;

const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);

export function statusOf(doc: Doc, now = new Date()): AnnouncementStatus {
  if (doc.state === 'draft') return 'draft';
  if (doc.state === 'off' || doc.state === 'applied') return 'off';
  if (doc.expiresAt && doc.expiresAt.getTime() <= now.getTime()) return 'expired';
  if (doc.publishAt && doc.publishAt.getTime() > now.getTime()) return 'scheduled';
  return 'active';
}

function toOwnerDTO(doc: Doc, now: Date, effectivePinIds: Set<string>): OwnerAnnouncementDTO {
  const auto = generateCopy(doc.templateKey, doc.data);
  return {
    id: String(doc._id),
    templateKey: doc.templateKey,
    templateTitle: TEMPLATES[doc.templateKey].title,
    icon: doc.icon,
    color: doc.color,
    data: doc.data ?? {},
    title: doc.title,
    body: doc.body,
    autoTitle: auto.title,
    autoBody: auto.body,
    manualTitle: doc.manualTitle,
    manualBody: doc.manualBody,
    pin: doc.pin,
    publishAt: iso(doc.publishAt),
    expiresAt: iso(doc.expiresAt),
    autoExpiresAt: iso(autoExpiresAt(doc.templateKey, doc.data ?? {})),
    state: doc.state === 'applied' ? 'off' : doc.state,
    status: statusOf(doc, now),
    revisionOf: doc.revisionOf ? String(doc.revisionOf) : null,
    effectivePin: effectivePinIds.has(String(doc._id)),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function toPublicDTO(doc: Doc, effectiveId: string): PublicAnnouncementDTO {
  const d = doc.data ?? {};
  return {
    id: effectiveId,
    templateKey: doc.templateKey,
    icon: doc.icon,
    color: doc.color,
    title: doc.title,
    body: doc.body,
    pin: doc.pin,
    publishAt: iso(doc.publishAt),
    expiresAt: iso(doc.expiresAt),
    eventDate: doc.templateKey === 'EVENT' ? (d.event || null) : null,
    eventStart: doc.templateKey === 'EVENT' ? (d.start || null) : null,
    eventEnd: doc.templateKey === 'EVENT' ? (d.end || null) : null,
    place: doc.templateKey === 'EVENT' ? (d.place || null) : null,
  };
}

/** Deterministic ordering: latest publishAt, then _id descending. */
function compareDocs(a: Doc, b: Doc): number {
  const at = (a.publishAt?.getTime() ?? 0) - (b.publishAt?.getTime() ?? 0);
  if (at !== 0) return -at;
  return String(a._id) < String(b._id) ? 1 : String(a._id) > String(b._id) ? -1 : 0;
}

interface EffectiveEntry {
  doc: Doc;
  effectiveId: string;
  /** True for a scheduled revision that replaces its base. */
  isRevision: boolean;
}

/**
 * Resolve what is public at `now`, purely from UTC instants (no cron/client timers).
 * A due scheduled revision replaces its base announcement; a future revision is
 * invisible while the base stays public. Ties break by publishAt desc, _id desc.
 */
export function resolveEffective(docs: Doc[], now = new Date()): EffectiveEntry[] {
  const live = docs
    .filter((d) => d.state === 'live')
    .sort(compareDocs);
  const byId = new Map(live.map((d) => [String(d._id), d]));
  const dueRevisions = new Map<string, Doc>();
  for (const doc of live) {
    if (!doc.revisionOf) continue;
    const baseId = String(doc.revisionOf);
    if (statusOf(doc, now) !== 'active') continue;
    // `live` is already sorted: first due revision per base wins deterministically.
    if (!dueRevisions.has(baseId)) dueRevisions.set(baseId, doc);
  }
  const replacedIds = new Set(dueRevisions.keys());
  const out: EffectiveEntry[] = [];
  for (const doc of live) {
    const id = String(doc._id);
    if (doc.revisionOf) {
      if (dueRevisions.get(String(doc.revisionOf))?._id.equals(doc._id)) {
        out.push({ doc, effectiveId: String(doc.revisionOf), isRevision: true });
      }
      continue;
    }
    if (replacedIds.has(id)) continue;
    if (statusOf(doc, now) !== 'active') continue;
    out.push({ doc, effectiveId: id, isRevision: false });
  }
  out.sort((a, b) => compareDocs(a.doc, b.doc));
  const pinned = out.find((e) => e.doc.pin);
  return pinned ? [pinned, ...out.filter((e) => e !== pinned)] : out;
}

/** Converge sibling pins once a scheduled pin becomes effective (no client timers). */
async function convergePins(stylistId: string, effective: EffectiveEntry[], now: Date): Promise<void> {
  const keep = effective.find((e) => e.doc.pin)?.doc;
  if (!keep) return;
  const pinnedId = keep.revisionOf ? String(keep.revisionOf) : String(keep._id);
  const revisionIds = effective.filter((e) => e.isRevision).map((e) => String(e.doc._id));
  const exclude = Array.from(new Set([pinnedId, ...revisionIds, String(keep._id)]));
  await ProfileAnnouncement.updateMany(
    {
      stylistId,
      state: 'live',
      pin: true,
      publishAt: { $lte: now },
      _id: { $nin: exclude },
    },
    { $set: { pin: false } },
  );
}

/** Clear active sibling pins atomically before applying a new immediate pin. */
async function clearActivePins(
  stylistId: string,
  excludeIds: string[],
  now: Date,
): Promise<void> {
  await ProfileAnnouncement.updateMany(
    {
      stylistId,
      state: 'live',
      pin: true,
      publishAt: { $lte: now },
      _id: { $nin: excludeIds },
    },
    { $set: { pin: false } },
  );
}

function normalizeData(raw: AnnouncementData): AnnouncementData {
  const out: AnnouncementData = { ...raw };
  for (const key of ['duration', 'pct', 'ref', 'friend', 'amount'] as const) {
    const v = out[key];
    if (typeof v === 'string' && v.trim() !== '') {
      (out as Record<string, unknown>)[key] = Number(v.trim());
    }
  }
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === 'string') (out as Record<string, unknown>)[k] = v.trim();
  }
  return out;
}

const isRealIsoDay = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
};

function iconAndColor(key: TemplateKey, data: AnnouncementData): { icon: string; color: string } {
  const tpl = TEMPLATES[key];
  return {
    icon: key === 'CUSTOM' && data.symbol && ICON_OPTIONS.includes(data.symbol as never)
      ? data.symbol
      : tpl.icon,
    color: tpl.color,
  };
}

async function resolveServiceLabel(ownerId: string, serviceId?: string): Promise<string | undefined> {
  if (!serviceId || serviceId === 'all') return undefined;
  const link = await StylistService.exists({ stylistId: ownerId, serviceId });
  if (!link) {
    throw AppError.badRequest('این خدمت در فهرست خدمات شما نیست', 'INVALID_SERVICE');
  }
  const service = await Service.findById(serviceId).select('name').lean();
  if (!service) {
    throw AppError.badRequest('خدمت انتخاب‌شده یافت نشد', 'INVALID_SERVICE');
  }
  return service.name;
}

/** Full publish-time validation matching the reference form rules. */
async function preparePublish(
  ownerId: string,
  input: AnnouncementInput,
  now: Date,
): Promise<{
  data: AnnouncementData;
  title: string;
  body: string;
  icon: string;
  color: string;
  publishAt: Date;
  expiresAt: Date | null;
}> {
  const tpl = TEMPLATES[input.templateKey];
  const data = normalizeData(input.data);
  const serviceLabel = await resolveServiceLabel(ownerId, data.serviceId);
  if (serviceLabel) data.serviceLabel = serviceLabel;

  for (const field of tpl.fields) {
    if (field.when && !field.when(data)) {
      delete (data as Record<string, unknown>)[field.key];
      continue;
    }
    const value = data[field.key];
    const empty = value === undefined || value === null || String(value).trim() === '';
    if (field.type !== 'optional' && !(field.key === 'end' && data.event) && empty) {
      throw AppError.badRequest(`«${field.label}» رو کامل کن.`, 'VALIDATION_ERROR');
    }
    if (field.type === 'date' && !empty) {
      if (typeof value !== 'string' || !isRealIsoDay(value)) {
        throw AppError.badRequest(`تاریخ «${field.label}» معتبر نیست.`, 'VALIDATION_ERROR');
      }
    }
    if (field.type === 'number' && !empty) {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 9999999999) {
        throw AppError.badRequest(`${field.label} باید عدد صحیح باشه.`, 'VALIDATION_ERROR');
      }
    }
    if (field.type === 'days' && (!Array.isArray(value) || value.length === 0)) {
      throw AppError.badRequest(`«${field.label}» رو کامل کن.`, 'VALIDATION_ERROR');
    }
  }

  const num = (v: unknown) => Number(v ?? 0) || 0;
  const percentInvalid =
    (data.ref !== undefined &&
      (num(data.ref) > 100 || num(data.friend) > 100 || num(data.ref) + num(data.friend) === 0)) ||
    (data.reward === 'درصد تخفیف' && !(num(data.pct) > 0 && num(data.pct) <= 100)) ||
    (data.unit === 'درصد' && num(data.amount) > 100);
  if (percentInvalid) {
    throw AppError.badRequest('درصدها بین ۰ و ۱۰۰ باشن و حداقل یک تخفیف مثبت باشه.', 'VALIDATION_ERROR');
  }
  if (
    (input.templateKey === 'GUARANTEE' && num(data.duration) <= 0) ||
    (input.templateKey === 'DISCOUNT' && num(data.amount) <= 0)
  ) {
    throw AppError.badRequest('مقدار تخفیف یا مدت ضمانت باید مثبت باشه.', 'VALIDATION_ERROR');
  }
  if (data.end && data.start && data.end <= data.start) {
    throw AppError.badRequest('ساعت پایان باید بعد از شروع باشه.', 'VALIDATION_ERROR');
  }
  if (data.back && data.from && data.back <= data.from) {
    throw AppError.badRequest('ترتیب تاریخ‌ها رو بررسی کن.', 'VALIDATION_ERROR');
  }
  if (data.to && data.from && data.term !== 'دائمی' && data.to < data.from) {
    throw AppError.badRequest('ترتیب تاریخ‌ها رو بررسی کن.', 'VALIDATION_ERROR');
  }

  const copy = generateCopy(input.templateKey, data, input);
  const title = (input.manualTitle ? input.title : copy.title).trim();
  const body = (input.manualBody ? input.body : copy.body).trim();
  if (!title || !body || title.length > 60 || body.length > 1000) {
    throw AppError.badRequest('عنوان و متن رو در محدوده مجاز کامل کن.', 'VALIDATION_ERROR');
  }

  const publishAt = input.publishAt ? new Date(input.publishAt) : now;
  if (Number.isNaN(publishAt.getTime())) {
    throw AppError.badRequest('زمان انتشار نامعتبر است', 'VALIDATION_ERROR');
  }
  if (input.publishAt && publishAt.getTime() <= now.getTime()) {
    throw AppError.badRequest('زمان انتشار باید در آینده باشه.', 'VALIDATION_ERROR');
  }
  const derived = autoExpiresAt(input.templateKey, data);
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : derived;
  if (input.expiresAt && Number.isNaN(expiresAt!.getTime())) {
    throw AppError.badRequest('زمان پایان نامعتبر است', 'VALIDATION_ERROR');
  }
  if (expiresAt && expiresAt.getTime() <= publishAt.getTime()) {
    throw AppError.badRequest('پایان نمایش باید بعد از زمان انتشار باشه.', 'VALIDATION_ERROR');
  }
  if (derived && expiresAt && expiresAt.getTime() > derived.getTime()) {
    throw AppError.badRequest('پایان نمایش از اعتبار قالب بیشتره.', 'VALIDATION_ERROR');
  }

  return { data, title, body, ...iconAndColor(input.templateKey, data), publishAt, expiresAt };
}

async function ownedDoc(ownerId: string, id: string): Promise<Doc> {
  if (!Types.ObjectId.isValid(id)) throw AppError.badRequest('شناسه نامعتبر است', 'INVALID_ID');
  const doc = await ProfileAnnouncement.findOne({ _id: id, stylistId: ownerId, state: { $ne: 'applied' } });
  if (!doc) throw AppError.notFound('پیام یافت نشد', 'ANNOUNCEMENT_NOT_FOUND');
  return doc;
}

async function ownedBase(ownerId: string, id: string): Promise<Doc> {
  const doc = await ownedDoc(ownerId, id);
  if (doc.state !== 'live' || doc.revisionOf) {
    throw AppError.badRequest('این پیام قابل ویرایش با نسخه جدید نیست', 'INVALID_REVISION_TARGET');
  }
  return doc;
}

function contentFields(
  prepared: Awaited<ReturnType<typeof preparePublish>>,
  input: AnnouncementInput,
) {
  return {
    templateKey: input.templateKey,
    data: prepared.data,
    title: prepared.title,
    body: prepared.body,
    manualTitle: input.manualTitle,
    manualBody: input.manualBody,
    icon: prepared.icon,
    color: prepared.color,
    pin: input.pin,
    publishAt: prepared.publishAt,
    expiresAt: prepared.expiresAt,
  };
}

/** Apply a validated live publication, handling scheduled revisions and pinned replacement. */
async function applyLive(
  ownerId: string,
  input: AnnouncementInput,
  prepared: Awaited<ReturnType<typeof preparePublish>>,
  now: Date,
  draftId?: string,
): Promise<Doc> {
  const fields = contentFields(prepared, input);
  const isScheduled = prepared.publishAt.getTime() > now.getTime();

  if (input.revisionOf) {
    const base = await ownedBase(ownerId, input.revisionOf);
    const baseId = String(base._id);
    if (isScheduled) {
      // Prior published version stays visible until this instant becomes due.
      const set = { ...fields, state: 'live' as const, revisionOf: base._id };
      if (draftId) {
        const updated = await ProfileAnnouncement.findOneAndUpdate(
          { _id: draftId, stylistId: ownerId, state: 'draft' },
          { $set: set },
          { new: true },
        );
        if (updated) return updated;
      }
      return ProfileAnnouncement.create({ stylistId: ownerId, ...set });
    }
    // Immediate replacement: update the published document atomically.
    if (input.pin) await clearActivePins(ownerId, [baseId], now);
    const replaced = await ProfileAnnouncement.findOneAndUpdate(
      { _id: base._id, stylistId: ownerId },
      { $set: { ...fields, publishAt: now, state: 'live' as const, revisionOf: null } },
      { new: true },
    );
    if (!replaced) throw AppError.notFound('پیام یافت نشد', 'ANNOUNCEMENT_NOT_FOUND');
    if (draftId) {
      await ProfileAnnouncement.deleteOne({ _id: draftId, stylistId: ownerId, state: 'draft' });
    }
    return replaced;
  }

  if (input.pin && !isScheduled) await clearActivePins(ownerId, [], now);
  if (draftId) {
    const updated = await ProfileAnnouncement.findOneAndUpdate(
      { _id: draftId, stylistId: ownerId, state: 'draft' },
      { $set: { ...fields, state: 'live' as const, revisionOf: null } },
      { new: true },
    );
    if (updated) return updated;
  }
  return ProfileAnnouncement.create({
    stylistId: ownerId,
    ...fields,
    state: 'live',
    revisionOf: null,
  });
}

function draftFields(ownerId: string, input: AnnouncementInput): Record<string, unknown> {
  const data = normalizeData(input.data);
  const { icon, color } = iconAndColor(input.templateKey, data);
  const copy = generateCopy(input.templateKey, data, input);
  const publishAt = input.publishAt ? new Date(input.publishAt) : null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;
  return {
    stylistId: ownerId,
    templateKey: input.templateKey,
    data,
    title: input.manualTitle ? input.title : copy.title,
    body: input.manualBody ? input.body : copy.body,
    manualTitle: input.manualTitle,
    manualBody: input.manualBody,
    icon,
    color,
    pin: input.pin,
    publishAt: publishAt && !Number.isNaN(publishAt.getTime()) ? publishAt : null,
    expiresAt: expiresAt && !Number.isNaN(expiresAt.getTime()) ? expiresAt : null,
    state: 'draft',
    revisionOf: null,
  };
}

export async function listOwner(
  ownerId: string,
  status?: string,
  now = new Date(),
): Promise<{
  items: OwnerAnnouncementDTO[];
  counts: Record<'all' | AnnouncementStatus, number>;
}> {
  const docs = await ProfileAnnouncement.find({
    stylistId: ownerId,
    state: { $ne: 'applied' },
  }).sort({ createdAt: -1, _id: -1 });
  const effective = resolveEffective(docs, now);
  const effectivePinIds = new Set(
    effective.filter((e) => e.doc.pin).map((e) => e.effectiveId),
  );
  const all = docs.map((d) => toOwnerDTO(d, now, effectivePinIds));
  const counts = {
    all: all.length,
    active: all.filter((i) => i.status === 'active').length,
    scheduled: all.filter((i) => i.status === 'scheduled').length,
    draft: all.filter((i) => i.status === 'draft').length,
    off: all.filter((i) => i.status === 'off').length,
    expired: all.filter((i) => i.status === 'expired').length,
  };
  const items = status && status !== 'all' ? all.filter((i) => i.status === status) : all;
  return { items, counts };
}

export async function getOwner(ownerId: string, id: string, now = new Date()): Promise<OwnerAnnouncementDTO> {
  const doc = await ownedDoc(ownerId, id);
  const docs = await ProfileAnnouncement.find({ stylistId: ownerId, state: { $ne: 'applied' } });
  const effectivePinIds = new Set(
    resolveEffective(docs, now).filter((e) => e.doc.pin).map((e) => e.effectiveId),
  );
  return toOwnerDTO(doc, now, effectivePinIds);
}

export async function create(ownerId: string, input: AnnouncementInput, now = new Date()): Promise<OwnerAnnouncementDTO> {
  if (input.revisionOf) await ownedBase(ownerId, input.revisionOf);
  let doc: Doc;
  if (input.state === 'draft') {
    const fields = draftFields(ownerId, input);
    doc = await ProfileAnnouncement.create({
      ...fields,
      revisionOf: input.revisionOf ? new Types.ObjectId(input.revisionOf) : null,
    });
  } else {
    const prepared = await preparePublish(ownerId, input, now);
    doc = await applyLive(ownerId, input, prepared, now);
  }
  return getOwner(ownerId, String(doc._id), now);
}

export async function update(
  ownerId: string,
  id: string,
  patch: Partial<AnnouncementInput>,
  now = new Date(),
): Promise<OwnerAnnouncementDTO> {
  const doc = await ownedDoc(ownerId, id);
  if (doc.state !== 'draft') {
    throw AppError.conflict('برای ویرایش پیام منتشرشده، نسخه جدید بسازید', 'EDIT_PUBLISHED_VIA_REVISION');
  }
  const input: AnnouncementInput = {
    templateKey: patch.templateKey ?? doc.templateKey,
    data: patch.data ?? doc.data ?? {},
    title: patch.title ?? doc.title,
    body: patch.body ?? doc.body,
    manualTitle: patch.manualTitle ?? doc.manualTitle,
    manualBody: patch.manualBody ?? doc.manualBody,
    pin: patch.pin ?? doc.pin,
    publishAt: patch.publishAt !== undefined ? patch.publishAt : iso(doc.publishAt),
    expiresAt: patch.expiresAt !== undefined ? patch.expiresAt : iso(doc.expiresAt),
    state: patch.state ?? 'draft',
    revisionOf: patch.revisionOf !== undefined ? patch.revisionOf : (doc.revisionOf ? String(doc.revisionOf) : null),
  };
  if (input.state === 'draft') {
    const fields = draftFields(ownerId, input);
    delete fields.stylistId;
    await ProfileAnnouncement.updateOne(
      { _id: doc._id, stylistId: ownerId, state: 'draft' },
      { $set: { ...fields, revisionOf: input.revisionOf ? new Types.ObjectId(input.revisionOf) : null } },
    );
  } else {
    const prepared = await preparePublish(ownerId, input, now);
    const applied = await applyLive(ownerId, input, prepared, now, id);
    return getOwner(ownerId, String(applied._id), now);
  }
  return getOwner(ownerId, id, now);
}

export async function setPin(
  ownerId: string,
  id: string,
  pin: boolean,
  now = new Date(),
): Promise<OwnerAnnouncementDTO> {
  const doc = await ownedDoc(ownerId, id);
  if (doc.state !== 'live' || statusOf(doc, now) === 'expired') {
    throw AppError.badRequest('فقط پیام فعال یا زمان‌بندی‌شده را می‌توان پین کرد', 'INVALID_PIN_TARGET');
  }
  const isDue = !doc.publishAt || doc.publishAt.getTime() <= now.getTime();
  if (pin && isDue) {
    const exclude = [String(doc._id)];
    if (doc.revisionOf) exclude.push(String(doc.revisionOf));
    await clearActivePins(ownerId, exclude, now);
  }
  await ProfileAnnouncement.updateOne({ _id: doc._id, stylistId: ownerId }, { $set: { pin } });
  return getOwner(ownerId, id, now);
}

export async function turnOff(ownerId: string, id: string): Promise<OwnerAnnouncementDTO> {
  const doc = await ownedDoc(ownerId, id);
  if (doc.state !== 'live') {
    throw AppError.badRequest('این پیام از قبل غیرفعال است', 'INVALID_STATE');
  }
  await ProfileAnnouncement.updateOne(
    { _id: doc._id, stylistId: ownerId },
    { $set: { state: 'off', pin: false } },
  );
  if (!doc.revisionOf) {
    await ProfileAnnouncement.updateMany(
      { stylistId: ownerId, revisionOf: doc._id, state: 'live' },
      { $set: { state: 'off', pin: false } },
    );
  }
  return getOwner(ownerId, id);
}

export async function duplicate(ownerId: string, id: string): Promise<OwnerAnnouncementDTO> {
  const doc = await ownedDoc(ownerId, id);
  const fields = draftFields(ownerId, {
    templateKey: doc.templateKey,
    data: doc.data ?? {},
    title: doc.title,
    body: doc.body,
    manualTitle: doc.manualTitle,
    manualBody: doc.manualBody,
    pin: false,
    state: 'draft',
  });
  const copy = await ProfileAnnouncement.create(fields);
  return getOwner(ownerId, String(copy._id));
}

export async function remove(ownerId: string, id: string): Promise<void> {
  await ownedDoc(ownerId, id);
  await ProfileAnnouncement.deleteMany({
    stylistId: ownerId,
    $or: [{ _id: new Types.ObjectId(id) }, { revisionOf: new Types.ObjectId(id) }],
  });
}

export async function listPublic(
  rawStylistId: string,
  now = new Date(),
): Promise<{ items: PublicAnnouncementDTO[]; total: number }> {
  const docs = await ProfileAnnouncement.find({ stylistId: rawStylistId, state: 'live' });
  const effective = resolveEffective(docs, now);
  const pinned = effective.find((e) => e.doc.pin);
  await convergePins(rawStylistId, effective, now);
  // Reflect the converged pin state in this response without waiting for a re-read.
  for (const entry of effective) {
    if (entry !== pinned) entry.doc.pin = false;
  }
  return {
    items: effective.map((e) => toPublicDTO(e.doc, e.effectiveId)),
    total: effective.length,
  };
}

/** Default data for a template (used by tests and the API metadata endpoint). */
export { initialData };
