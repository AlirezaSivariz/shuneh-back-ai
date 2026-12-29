import { config } from '../../config/env';
import { Coupon } from '../../models/Coupon';
import { CouponSmsDelivery, type CouponSmsState } from '../../models/CouponSmsDelivery';
import { User } from '../../models/User';
import { toJalaliLabel, toPersianDigits } from '../../utils/jalali';
import { smsProvider } from '../../utils/sms';
import { customerContactFilter } from '../customer/customer.contacts';

interface CouponSmsOffer {
  code: string;
  type: 'percentage' | 'fixed';
  value: number;
  validUntil?: string | null;
  newCustomersOnly?: boolean;
  minBookingAmount?: number;
  maxDiscountAmount?: number | null;
  categoryIds?: readonly unknown[];
  stylistIds?: readonly unknown[];
}

const toman = (value: number) => `${toPersianDigits(value.toLocaleString('en-US'))} تومان`;

export function couponSmsText(offer: CouponSmsOffer) {
  const discount = offer.type === 'percentage' ? `${toPersianDigits(offer.value)}٪` : toman(offer.value);
  const conditions = [
    offer.newCustomersOnly && 'فقط برای اولین رزرو',
    !!offer.categoryIds?.length && 'ویژهٔ خدمات منتخب',
    !!offer.stylistIds?.length && 'ویژهٔ متخصص‌های منتخب',
    !!offer.minBookingAmount && `حداقل مبلغ رزرو ${toman(offer.minBookingAmount)}`,
    offer.type === 'percentage' && !!offer.maxDiscountAmount && `تا سقف ${toman(offer.maxDiscountAmount)}`,
  ].filter(Boolean);

  return [
    'یه تخفیف از شونه برای نوبت بعدیت ✨',
    `موقع رزرو، کد ${offer.code} رو وارد کن و ${discount} تخفیف بگیر.`,
    conditions.length > 0 && conditions.join(' · '),
    offer.validUntil && `مهلت استفاده تا ${toJalaliLabel(offer.validUntil)}`,
    'https://shuneh.ir/',
  ].filter(Boolean).join('\n');
}

export function couponSmsAvailable() {
  return config.smsDriver === 'limosms' && !!config.limoSmsApiKey && !!config.limoSmsSenderNumber;
}

export async function previewCouponSms(offer: CouponSmsOffer) {
  return {
    recipients: await User.countDocuments(customerContactFilter()),
    message: couponSmsText(offer),
    available: couponSmsAvailable(),
  };
}

function eligibleCoupon(now: Date) {
  return {
    smsQueuedAt: { $type: 'date' as const },
    smsFinishedAt: null,
    isActive: true,
    $and: [
      { $or: [{ validFrom: null }, { validFrom: { $lte: now } }] },
      { $or: [{ validUntil: null }, { validUntil: { $gte: now } }] },
      { $or: [{ usageLimit: null }, { $expr: { $lt: ['$usageCount', '$usageLimit'] } }] },
    ],
  };
}

const BATCH_SIZE = 25;

export async function sendQueuedCouponSms(now = new Date()): Promise<void> {
  if (!couponSmsAvailable()) return;
  await CouponSmsDelivery.init();
  const eligible = eligibleCoupon(now);
  const coupon = await Coupon.findOne(eligible).sort({ smsQueuedAt: 1, _id: 1 }).lean();
  if (!coupon?.smsQueuedAt) return;

  const recipients = await User.find({
    ...customerContactFilter(),
    $or: [{ createdAt: { $lte: coupon.smsQueuedAt } }, { createdAt: null }],
    ...(coupon.smsLastCustomerId ? { _id: { $gt: coupon.smsLastCustomerId } } : {}),
  }).sort({ _id: 1 }).select('phone').limit(BATCH_SIZE).lean();

  for (const recipient of recipients) {
    const current = await Coupon.findOne({ ...eligibleCoupon(new Date()), _id: coupon._id }).lean();
    if (!current) return;

    const key = { couponId: coupon._id, customerId: recipient._id };
    const claim = await CouponSmsDelivery.updateOne(
      key,
      { $setOnInsert: { state: 'unknown' } },
      { upsert: true },
    ).catch((error: { code?: number }) => {
      if (error.code === 11000) return null;
      throw error;
    });

    // An ambiguous gateway response or a restart after claiming cannot cause a second send.
    if (claim?.upsertedCount === 1) {
      const message = couponSmsText({ ...current, validUntil: current.validUntil?.toISOString().slice(0, 10) });
      const state: CouponSmsState = (await smsProvider.send(recipient.phone, message, {
        event: 'platform_coupon_campaign',
        singleAttempt: true,
      })) ?? 'unknown';
      await CouponSmsDelivery.updateOne(key, { $set: { state } });
    }

    await Coupon.updateOne(
      { _id: coupon._id },
      { $max: { smsLastCustomerId: recipient._id } },
      { timestamps: false },
    );
  }

  if (recipients.length < BATCH_SIZE) {
    await Coupon.updateOne(
      { _id: coupon._id, smsFinishedAt: null },
      { $set: { smsFinishedAt: new Date() } },
      { timestamps: false },
    );
  }
}
