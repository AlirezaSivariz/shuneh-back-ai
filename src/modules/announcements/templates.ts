/**
 * Smart profile announcements: the 10 templates, field conditions, deterministic
 * Persian copy generation and template-derived expiration.
 *
 * Mirrors the readable design reference (Shuneh-UI/templates.js) with real
 * owner-scoped service IDs instead of demo service names.
 */

export const TEMPLATE_KEYS = [
  'GUARANTEE',
  'BIRTHDAY',
  'REFERRAL',
  'EVENT',
  'DISCOUNT',
  'VACATION',
  'WORKING_HOURS',
  'FREE_SERVICE',
  'IMPORTANT',
  'CUSTOM',
] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const REPAIR_OPTIONS = ['ترمیم رایگان', 'اصلاح رایگان', 'انجام مجدد خدمت', 'سایر'] as const;
export const REWARD_OPTIONS = ['خدمات رایگان', 'درصد تخفیف', 'هدیه دلخواه'] as const;
export const PERIOD_OPTIONS = ['روز تولد', 'هفته تولد', 'ماه تولد'] as const;
export const DISCOUNT_UNITS = ['درصد', 'تومان'] as const;
export const TERM_OPTIONS = ['دائمی', 'موقت'] as const;
export const WEEK_DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'] as const;
export const ICON_OPTIONS = [
  'heart', 'gift', 'star', 'sparkles', 'shield-check', 'calendar-days', 'bell',
  'megaphone', 'users-round', 'cake', 'flower-2', 'smile', 'scissors', 'crown',
  'clock-3', 'message-square-heart',
] as const;

export interface AnnouncementData {
  serviceId?: string;
  serviceLabel?: string;
  duration?: number | string;
  repair?: string;
  other?: string;
  reward?: string;
  pct?: number | string;
  gift?: string;
  period?: string;
  ref?: number | string;
  friend?: number | string;
  name?: string;
  event?: string;
  start?: string;
  end?: string;
  place?: string;
  offer?: string;
  unit?: string;
  amount?: number | string;
  from?: string;
  back?: string;
  to?: string;
  days?: string[];
  term?: string;
  free?: string;
  condition?: string;
  symbol?: string;
  extra?: string;
}

export type FieldType =
  | 'text' | 'number' | 'select' | 'date' | 'time' | 'days' | 'icons'
  | 'optional' | 'service' | 'body';

export interface FieldSpec {
  key: keyof AnnouncementData;
  label: string;
  type: FieldType;
  options?: readonly string[];
  initial?: unknown;
  when?: (d: AnnouncementData) => boolean;
}

export interface TemplateSpec {
  key: TemplateKey;
  title: string;
  icon: string;
  color: string;
  hint: string;
  fields: FieldSpec[];
  generate: (d: AnnouncementData) => [string, string];
}

export const fa = (v: unknown): string =>
  String(v ?? '').replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)]);

const pretty = (s?: string): string => (s ? fa(s) : '…');
const num = (v: unknown): number => Number(v ?? 0) || 0;

export const TEMPLATES: Record<TemplateKey, TemplateSpec> = {
  GUARANTEE: {
    key: 'GUARANTEE', title: 'ضمانت خدمات', icon: 'shield-check', color: '#34d399',
    hint: 'مدت و شرایط ضمانت',
    fields: [
      { key: 'serviceId', label: 'خدمات مشمول', type: 'service' },
      { key: 'duration', label: 'مدت ضمانت به روز', type: 'number', initial: 7 },
      { key: 'repair', label: 'نوع ضمانت', type: 'select', options: REPAIR_OPTIONS },
      { key: 'other', label: 'نوع ضمانت', type: 'text', when: (d) => d.repair === 'سایر' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => {
      const guarantee = d.other || d.repair || '';
      const service = d.serviceId && d.serviceId !== 'all' ? d.serviceLabel || d.serviceId : 'دریافت خدمات';
      return [
        `${guarantee} تا ${fa(d.duration)} روز ❤️`,
        `اگه تا ${fa(d.duration)} روز بعد از ${service} مشکلی پیش اومد، برای ${guarantee} بهم پیام بده ❤️`,
      ];
    },
  },
  BIRTHDAY: {
    key: 'BIRTHDAY', title: 'هدیه تولد', icon: 'cake', color: '#f472b6',
    hint: 'هدیه‌ای برای روز تولد',
    fields: [
      { key: 'reward', label: 'نوع هدیه', type: 'select', options: REWARD_OPTIONS },
      { key: 'serviceId', label: 'خدمات مشمول', type: 'service' },
      { key: 'pct', label: 'درصد تخفیف', type: 'number', initial: 20, when: (d) => d.reward === 'درصد تخفیف' },
      { key: 'gift', label: 'نام هدیه', type: 'text', when: (d) => d.reward === 'هدیه دلخواه' },
      { key: 'period', label: 'زمان استفاده', type: 'select', options: PERIOD_OPTIONS },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => {
      const service = d.serviceId && d.serviceId !== 'all' ? d.serviceLabel || d.serviceId : 'همه خدمات';
      const giftText = d.gift
        ? `یه ${d.gift} برات دارم!`
        : d.reward === 'درصد تخفیف'
          ? `برای ${service}، ${fa(d.pct)}٪ تخفیف داری!`
          : `${service} مهمون منی ❤️`;
      return [`${d.period || ''}ت یه هدیه داری 🎂`, `${d.period || ''}ت ${giftText}`];
    },
  },
  REFERRAL: {
    key: 'REFERRAL', title: 'معرفی دوستان', icon: 'users-round', color: '#b794ff',
    hint: 'پاداش برای تو و دوستت',
    fields: [
      { key: 'ref', label: 'درصد تخفیف معرف', type: 'number', initial: 10 },
      { key: 'friend', label: 'درصد تخفیف دوست', type: 'number', initial: 5 },
      { key: 'serviceId', label: 'خدمات مشمول', type: 'service' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => {
      const service = d.serviceId && d.serviceId !== 'all' ? d.serviceLabel || d.serviceId : 'همه خدمات';
      const parts = [
        num(d.ref) ? `${fa(d.ref)}٪ تخفیف برای تو` : '',
        num(d.friend) ? `${fa(d.friend)}٪ تخفیف برای دوستت` : '',
      ].filter(Boolean).join(' و ') || '…';
      return ['معرفی دوست و تخفیف ویژه', `با معرفی هر دوست، ${parts} در نظر گرفتم. این پیشنهاد شامل ${service} می‌شه ❤️`];
    },
  },
  EVENT: {
    key: 'EVENT', title: 'جشن و رویداد', icon: 'party-popper', color: '#fbbf24',
    hint: 'دعوت به یک رویداد',
    fields: [
      { key: 'name', label: 'نام رویداد', type: 'text', initial: 'جشن افتتاحیه سالن' },
      { key: 'event', label: 'روز برگزاری', type: 'date' },
      { key: 'start', label: 'ساعت شروع', type: 'time', initial: '16:00' },
      { key: 'end', label: 'ساعت پایان (اختیاری)', type: 'time', initial: '' },
      { key: 'place', label: 'محل برگزاری (اختیاری)', type: 'optional' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => [`${d.name || ''} 🎉`, `به ${d.name || ''} دعوتی! خوشحال می‌شم اون روز کنارمون باشی ❤️`],
  },
  DISCOUNT: {
    key: 'DISCOUNT', title: 'تخفیف ویژه', icon: 'badge-percent', color: '#fb923c',
    hint: 'درصد یا مبلغ تخفیف',
    fields: [
      { key: 'offer', label: 'نام پیشنهاد', type: 'text', initial: 'تخفیف ویژه' },
      { key: 'unit', label: 'نوع تخفیف', type: 'select', options: DISCOUNT_UNITS },
      { key: 'amount', label: 'مقدار تخفیف', type: 'number', initial: 20 },
      { key: 'serviceId', label: 'خدمات مشمول', type: 'service' },
      { key: 'from', label: 'تاریخ شروع', type: 'date' },
      { key: 'to', label: 'تاریخ پایان', type: 'date' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => {
      const service = d.serviceId && d.serviceId !== 'all' ? d.serviceLabel || d.serviceId : 'همه خدمات';
      const amount = num(d.amount).toLocaleString('fa-IR');
      return [
        `${d.offer || ''} | ${amount} ${d.unit || ''}`,
        `از ${pretty(d.from)} تا ${pretty(d.to)} برای ${service}، ${amount} ${d.unit || ''} تخفیف داری.‌`,
      ];
    },
  },
  VACATION: {
    key: 'VACATION', title: 'اعلام مرخصی', icon: 'plane', color: '#60a5fa',
    hint: 'تاریخ رفت و برگشت',
    fields: [
      { key: 'from', label: 'تاریخ شروع', type: 'date' },
      { key: 'back', label: 'اولین روز بازگشت', type: 'date' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => [
      'چند روزی در مرخصی هستم 🌱',
      `از ${pretty(d.from)} در مرخصی‌ام و از ${pretty(d.back)} دوباره در خدمتتون هستم ❤️`,
    ],
  },
  WORKING_HOURS: {
    key: 'WORKING_HOURS', title: 'تغییر ساعت کاری', icon: 'clock-3', color: '#22d3ee',
    hint: 'روزها و ساعت‌های جدید',
    fields: [
      { key: 'days', label: 'روزهای هفته', type: 'days', initial: ['شنبه'] },
      { key: 'start', label: 'از ساعت', type: 'time', initial: '10:00' },
      { key: 'end', label: 'تا ساعت', type: 'time', initial: '19:00' },
      { key: 'from', label: 'تاریخ شروع', type: 'date' },
      { key: 'term', label: 'مدت تغییر', type: 'select', options: TERM_OPTIONS },
      { key: 'to', label: 'تاریخ پایان', type: 'date', when: (d) => d.term === 'موقت' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => {
      const days = Array.isArray(d.days) && d.days.length ? d.days.join('، ') : '…';
      return [
        'تغییر ساعت کاری',
        `از ${pretty(d.from)}${d.to ? ' تا ' + pretty(d.to) : ''}، روزهای ${days} از ساعت ${fa(d.start)} تا ${fa(d.end)} در خدمتتون هستم.‌`,
      ];
    },
  },
  FREE_SERVICE: {
    key: 'FREE_SERVICE', title: 'خدمات رایگان', icon: 'gift', color: '#2dd4bf',
    hint: 'خدمتی که هدیه می‌دی',
    fields: [
      { key: 'free', label: 'نام خدمت (انتخاب یا تایپ)', type: 'text', initial: 'اصلاح فرم' },
      { key: 'condition', label: 'شرط دریافت (اختیاری)', type: 'optional' },
      { key: 'extra', label: 'شرایط یا توضیحات تکمیلی (اختیاری)', type: 'optional' },
    ],
    generate: (d) => [
      `${d.free || ''} رایگان ❤️`,
      `${d.condition ? d.condition + '، ' : ''}برای ${d.free || ''} هزینه‌ای ازتون نمی‌گیرم ❤️`,
    ],
  },
  IMPORTANT: {
    key: 'IMPORTANT', title: 'اطلاعیه مهم', icon: 'megaphone', color: '#fb7185',
    hint: 'خبر مهم برای مشتری‌ها',
    fields: [],
    generate: () => ['اطلاعیه مهم', ''],
  },
  CUSTOM: {
    key: 'CUSTOM', title: 'پیام دلخواه', icon: 'pen-line', color: '#b1c2db',
    hint: 'متن و آیکون به انتخاب تو',
    fields: [{ key: 'symbol', label: 'آیکون پیام', type: 'icons', initial: 'heart' }],
    generate: () => ['', ''],
  },
};

export const isTemplateKey = (v: unknown): v is TemplateKey =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(TEMPLATES, v);

export function stripConditionalFields(key: TemplateKey, data: AnnouncementData): AnnouncementData {
  const out: AnnouncementData = { ...data };
  for (const f of TEMPLATES[key].fields) {
    if (f.when && !f.when(out)) delete out[f.key];
  }
  return out;
}

/** Deterministic title/body from template fields, respecting independent manual flags. */
export function generateCopy(
  key: TemplateKey,
  rawData: AnnouncementData,
  current: { title?: string; body?: string; manualTitle?: boolean; manualBody?: boolean } = {},
): { title: string; body: string; data: AnnouncementData } {
  const data = stripConditionalFields(key, rawData);
  const [autoTitle, autoBody] = TEMPLATES[key].generate(data);
  const autoFullBody = [autoBody, data.extra?.trim()].filter(Boolean).join('\n');
  return {
    data,
    title: current.manualTitle ? (current.title ?? '') : autoTitle,
    body: current.manualBody ? (current.body ?? '') : autoFullBody,
  };
}

/** Iran wall-clock instant (UTC+03:30, no DST) from a Gregorian ISO day + HH:MM. */
export const IRAN_OFFSET = '+03:30';
export function iranInstant(isoDate: string, clock = '00:00:00'): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== m - 1 ||
    check.getUTCDate() !== d
  ) {
    return null;
  }
  const time = /^\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(clock) ? clock : '00:00:00';
  const instant = new Date(`${isoDate}T${time}${IRAN_OFFSET}`);
  return Number.isNaN(instant.getTime()) ? null : instant;
}

/** Iranian day end (23:59:59.999 Asia/Tehran = 20:59:59.999 UTC), or day start. */
export function iranDayInstant(isoDate: string, endOfDay = true): Date | null {
  return iranInstant(isoDate, endOfDay ? '23:59:59.999' : '00:00:00');
}

/** Template-derived expiration when the announced offer has a natural end. */
export function autoExpiresAt(key: TemplateKey, data: AnnouncementData): Date | null {
  if (key === 'EVENT' && data.event) {
    return iranInstant(data.event, /^\d{2}:\d{2}$/.test(data.end ?? '') ? `${data.end}:00` : '23:59:59.999');
  }
  if (key === 'VACATION' && data.back) return iranDayInstant(data.back, false);
  if (key === 'DISCOUNT' && data.to) return iranDayInstant(data.to, true);
  if (key === 'WORKING_HOURS' && data.term === 'موقت' && data.to) return iranDayInstant(data.to, true);
  return null;
}

/** Default field values for a freshly picked template. */
export function initialData(key: TemplateKey): AnnouncementData {
  const out: AnnouncementData = {};
  for (const field of TEMPLATES[key].fields) {
    if (field.initial !== undefined) (out as Record<string, unknown>)[field.key] = field.initial;
    else if (Array.isArray(field.options)) (out as Record<string, unknown>)[field.key] = field.options[0];
    else if (field.type === 'days') out.days = [];
    else (out as Record<string, unknown>)[field.key] = '';
  }
  return out;
}
