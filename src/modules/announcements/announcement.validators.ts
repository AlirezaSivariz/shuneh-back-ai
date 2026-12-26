import { z } from 'zod';
import { ICON_OPTIONS, TEMPLATE_KEYS, WEEK_DAYS } from './templates';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'شناسه نامعتبر است');
const isoInstant = z.string().datetime({ offset: true, message: 'زمان نامعتبر است' });
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ نامعتبر است');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'ساعت نامعتبر است');
const shortText = (max: number) => z.string().trim().max(max);
const numeric = z.union([z.number(), z.string().trim()]);

export const announcementDataSchema = z
  .object({
    serviceId: shortText(64).optional(),
    serviceLabel: shortText(120).optional(),
    duration: numeric.optional(),
    repair: shortText(80).optional(),
    other: shortText(120).optional(),
    reward: shortText(80).optional(),
    pct: numeric.optional(),
    gift: shortText(120).optional(),
    period: shortText(80).optional(),
    ref: numeric.optional(),
    friend: numeric.optional(),
    name: shortText(120).optional(),
    event: isoDay.optional().or(z.literal('')),
    start: clock.optional().or(z.literal('')),
    end: clock.optional().or(z.literal('')),
    place: shortText(250).optional(),
    offer: shortText(120).optional(),
    unit: shortText(40).optional(),
    amount: numeric.optional(),
    from: isoDay.optional().or(z.literal('')),
    back: isoDay.optional().or(z.literal('')),
    to: isoDay.optional().or(z.literal('')),
    days: z.array(z.enum(WEEK_DAYS)).max(7).optional(),
    term: shortText(40).optional(),
    free: shortText(120).optional(),
    condition: shortText(250).optional(),
    symbol: z.enum(ICON_OPTIONS).optional(),
    extra: shortText(250).optional(),
  })
  .strict();

export const announcementWriteSchema = z.object({
  templateKey: z.enum(TEMPLATE_KEYS),
  data: announcementDataSchema.default({}),
  title: z.string().trim().max(60, 'عنوان حداکثر ۶۰ کاراکتر است').default(''),
  body: z.string().trim().max(1000, 'متن حداکثر ۱۰۰۰ کاراکتر است').default(''),
  manualTitle: z.boolean().default(false),
  manualBody: z.boolean().default(false),
  pin: z.boolean().default(false),
  /** null = publish immediately; a future instant = scheduled publication. */
  publishAt: isoInstant.nullable().optional(),
  /** null = no explicit display end (template-derived expiry still applies). */
  expiresAt: isoInstant.nullable().optional(),
  /** 'draft' saves incomplete work; 'live' publishes or schedules. */
  state: z.enum(['draft', 'live']).default('draft'),
  /** ID of a live announcement this scheduled revision will replace once due. */
  revisionOf: objectId.nullable().optional(),
});

export const announcementUpdateSchema = announcementWriteSchema.partial().extend({
  state: z.enum(['draft', 'live']).optional(),
});

export const announcementIdParamsSchema = z.object({ id: objectId });

export const announcementListQuerySchema = z.object({
  status: z.enum(['all', 'active', 'scheduled', 'draft', 'off', 'expired']).optional(),
});

export const announcementPinSchema = z.object({ pin: z.boolean() });

export const publicAnnouncementParamsSchema = z.object({ id: z.string().min(1) });
