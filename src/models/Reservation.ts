import { Schema, model, Document, Types } from 'mongoose';
import { iranWallClockToUtc } from '../utils/timezone';
import { ICancellationPolicy, cancellationPolicySchema } from './cancellationPolicy';
import { COUPON_CAMPAIGN_TYPES, CouponCampaignType } from './Coupon';

// ── Financial Adjustment Types ──────────────────────────────────────────────

export type AdjustmentType =
  | 'deposit'
  | 'booking_fee'
  | 'payable_on_site'
  | 'penalty_reschedule'
  | 'penalty_cancellation'
  | 'penalty_no_show'
  | 'penalty_policy_violation'
  | 'refund'
  | 'debt'
  | 'adjustment';

export const ADJUSTMENT_TYPES: AdjustmentType[] = [
  'deposit',
  'booking_fee',
  'payable_on_site',
  'penalty_reschedule',
  'penalty_cancellation',
  'penalty_no_show',
  'penalty_policy_violation',
  'refund',
  'debt',
  'adjustment',
];

/**
 * Every financial event that touches a reservation is recorded here.
 * Positive `amount` with `direction: 'debit'` = money collected from customer.
 * Positive `amount` with `direction: 'credit'` = money returned to customer.
 */
export interface IFinancialAdjustment {
  type: AdjustmentType;
  label: string;
  amount: number;
  direction: 'debit' | 'credit';
  status: 'pending' | 'applied' | 'settled';
  reason: string;
  createdAt: Date;
}

export const financialAdjustmentSchema = new Schema<IFinancialAdjustment>(
  {
    type: { type: String, enum: ADJUSTMENT_TYPES, required: true },
    label: { type: String, required: true },
    amount: { type: Number, required: true, min: 0 },
    direction: { type: String, enum: ['debit', 'credit'], required: true },
    status: { type: String, enum: ['pending', 'applied', 'settled'], default: 'applied' },
    reason: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

export type ReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'no_show';

export const RESERVATION_STATUSES: ReservationStatus[] = [
  'pending',
  'confirmed',
  'completed',
  'cancelled',
  'no_show',
];

export interface IReservation extends Document {
  _id: Types.ObjectId;
  customerId: Types.ObjectId;
  stylistId: Types.ObjectId;
  salonId: Types.ObjectId | null;
  serviceId: Types.ObjectId;
  /** All services in this booking (>= 1). serviceId mirrors serviceIds[0]. */
  serviceIds: Types.ObjectId[];
  /**
   * Per-service price/duration snapshot at booking time (for reporting).
   * The aggregate `price` equals the sum of items[].price.
   */
  items: { serviceId: Types.ObjectId; price: number; durationMin: number }[];
  /** Calendar day of the booking (Iran day in its UTC components). */
  date: Date;
  startTime: string; // HH:mm (Iran wall clock)
  endTime: string; // HH:mm (Iran wall clock)
  /** Absolute UTC instants derived from date + start/endTime in Iran time. */
  startAt: Date;
  reminderClaimedFor?: Date;
  endAt: Date;
  /** Total snapshot price of the booking (GROSS — sum of items[].price). */
  price?: number;
  /**
   * Discount snapshot (set only when a discount code was applied at booking).
   * `originalPrice` mirrors the gross `price`; `finalPrice` is what the customer
   * pays after `discountAmount`. `price` stays gross so existing reports are
   * unaffected; `finalPrice` carries the net charged amount.
   */
  discountCode?: string | null;
  discountType?: 'percentage' | 'fixed' | null;
  discountValue?: number | null;
  discountAmount?: number | null;
  originalPrice?: number | null;
  finalPrice?: number | null;
  /**
   * Immutable platform-coupon snapshot (set only when a Shuneh-funded coupon
   * was applied). `priceBeforeCoupon` is the amount after any stylist discount;
   * `discountAmount` is funded entirely by Shuneh and never reduces the
   * specialist's share. `depositAmount` is computed on `priceBeforeCoupon`.
   */
  coupon?: {
    couponId: Types.ObjectId;
    code: string;
    name: string | null;
    campaign: CouponCampaignType;
    type: 'percentage' | 'fixed';
    value: number;
    originalPrice: number;
    priceBeforeCoupon: number;
    discountAmount: number;
    finalPrice: number;
    platformFundedAmount: number;
    depositAmount: number;
    redemptionId?: Types.ObjectId | null;
  } | null;
  /** Deposit-related financial breakdown snapshotted at booking time. */
  deposit?: {
    amount: number;
    bookingFee: number;
    totalCharge: number;
    payableOnSite: number;
  } | null;
  /** Optional free-text note from the customer to the stylist (read-only for stylist). */
  customerNote?: string | null;
  /**
   * Shuneh Credit applied to the ONLINE payable (deposit + booking fee) at
   * booking time. The `deposit` block stays gross (invoice/commission/settlement
   * math untouched); only the gateway charge is reduced by this amount. Debit
   * happens at creation and is refunded if the hold is released/expires.
   */
  shunehCreditUsed?: number | null;
  /** Number of companions (extra people receiving the same service). 0 = customer only. */
  companionsCount?: number;
  /** Audit trail of reschedules (oldest → newest). */
  rescheduleHistory?: {
    fromDate: string;
    fromStartTime: string;
    toDate: string;
    toStartTime: string;
    by: 'customer' | 'stylist';
    at: Date;
    /** Reschedule policy snapshot (display/record only — no money moved yet). */
    free?: boolean;
    penaltyPercent?: number;
    penaltyAmount?: number | null;
  }[];
  /**
   * Cancellation policy outcome captured AT CANCEL TIME (display + record only).
   * No money is moved yet — a future settlement engine consumes this.
   * See `TODO(settlement)` in the reservation service.
   */
  cancellationOutcome?: {
    source: string;
    hoursBeforeStart: number;
    refundPercent: number;
    penaltyPercent: number;
    refundAmount: number | null;
    penaltyAmount: number | null;
    settled: boolean;
  } | null;
  status: ReservationStatus;
  /**
   * Online-payment lifecycle, independent of the booking `status`:
   *  - not_required → no gateway charge (free service or gateway off) → auto-confirmed.
   *  - awaiting     → a HOLD that blocks the slot until the customer pays; hidden
   *                   from booking lists and released if the payment fails/expires.
   *  - paid         → payment verified; the booking is a real, confirmed reservation.
   */
  paymentStatus: 'not_required' | 'awaiting' | 'paid';
  /** The gateway PaymentTransaction that settled this booking (once paid). */
  paymentTxId?: Types.ObjectId | null;
  paymentRefNumber?: string | null;
  paidAt?: Date | null;
  completedAt?: Date;
  /** Set once the post-completion (review/tip) SMS has been sent — prevents duplicates. */
  completionNotifiedAt?: Date | null;
  /** Who cancelled (set when status becomes 'cancelled'). */
  cancelledBy?: 'customer' | 'stylist' | 'admin' | null;
  cancelReason?: string | null;
  /**
   * When the customer accepted the cancellation/reschedule terms at booking
   * (legal transparency). `acceptedPolicies` snapshots the EXACT per-service
   * policies they agreed to.
   */
  policyAcceptedAt?: Date | null;
  acceptedPolicies?: { serviceId: Types.ObjectId; policy: ICancellationPolicy }[];
  /**
   * Independent financial adjustment records — the single source of truth for
   * every money event (deposit, fee, penalties, refunds, debt).
   */
  financialAdjustments: IFinancialAdjustment[];
  /** Count of CUSTOMER-initiated reschedules (specialist reschedules never count). */
  rescheduleCount: number;
  /** Maximum CUSTOMER reschedules allowed per the policy at booking/reschedule time. */
  maxReschedules: number;
  createdAt: Date;
  updatedAt: Date;
}

const reservationSchema = new Schema<IReservation>(
  {
    customerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    stylistId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', default: null },
    serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
    serviceIds: { type: [Schema.Types.ObjectId], ref: 'Service', default: [] },
    items: {
      type: [
        new Schema(
          {
            serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
            price: { type: Number, required: true, min: 0 },
            durationMin: { type: Number, required: true, min: 1 },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    date: { type: Date, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    startAt: { type: Date, required: true },
    reminderClaimedFor: { type: Date },
    endAt: { type: Date, required: true },
    price: { type: Number, min: 0 },
    discountCode: { type: String, default: null },
    discountType: { type: String, enum: ['percentage', 'fixed', null], default: null },
    discountValue: { type: Number, default: null, min: 0 },
    discountAmount: { type: Number, default: null, min: 0 },
    originalPrice: { type: Number, default: null, min: 0 },
    finalPrice: { type: Number, default: null, min: 0 },
    coupon: {
      type: new Schema(
        {
          couponId: { type: Schema.Types.ObjectId, ref: 'Coupon', required: true },
          code: { type: String, required: true },
          name: { type: String, default: null },
          campaign: { type: String, enum: COUPON_CAMPAIGN_TYPES, required: true },
          type: { type: String, enum: ['percentage', 'fixed'], required: true },
          value: { type: Number, required: true, min: 0 },
          originalPrice: { type: Number, required: true, min: 0 },
          priceBeforeCoupon: { type: Number, required: true, min: 0 },
          discountAmount: { type: Number, required: true, min: 0 },
          finalPrice: { type: Number, required: true, min: 0 },
          platformFundedAmount: { type: Number, required: true, min: 0 },
          depositAmount: { type: Number, required: true, min: 0 },
          redemptionId: { type: Schema.Types.ObjectId, ref: 'CouponRedemption', default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    customerNote: { type: String, default: null, maxlength: 500 },
    shunehCreditUsed: { type: Number, default: null, min: 0 },
    companionsCount: { type: Number, default: 0, min: 0 },
    rescheduleHistory: {
      type: [
        new Schema(
          {
            fromDate: { type: String, required: true },
            fromStartTime: { type: String, required: true },
            toDate: { type: String, required: true },
            toStartTime: { type: String, required: true },
            by: { type: String, enum: ['customer', 'stylist'], required: true },
            at: { type: Date, required: true },
            free: { type: Boolean, default: true },
            penaltyPercent: { type: Number, default: 0 },
            penaltyAmount: { type: Number, default: null },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // Cancellation policy outcome snapshot (display/record only — NOT settled).
    cancellationOutcome: {
      type: new Schema(
        {
          source: { type: String, required: true },
          hoursBeforeStart: { type: Number, required: true },
          refundPercent: { type: Number, required: true },
          penaltyPercent: { type: Number, required: true },
          refundAmount: { type: Number, default: null },
          penaltyAmount: { type: Number, default: null },
          // Will flip true once a real refund/penalty is executed (future gateway).
          settled: { type: Boolean, default: false },
        },
        { _id: false },
      ),
      default: null,
    },
    completionNotifiedAt: { type: Date, default: null },
    status: {
      type: String,
      enum: RESERVATION_STATUSES,
      default: 'pending',
      index: true,
    },
    paymentStatus: {
      type: String,
      enum: ['not_required', 'awaiting', 'paid'],
      default: 'not_required',
      index: true,
    },
    paymentTxId: { type: Schema.Types.ObjectId, ref: 'PaymentTransaction', default: null },
    paymentRefNumber: { type: String, default: null },
    paidAt: { type: Date, default: null },
    completedAt: { type: Date },
    cancelledBy: { type: String, enum: ['customer', 'stylist', 'admin', null], default: null },
    cancelReason: { type: String, default: null },
    // Customer's acceptance of the cancellation terms at booking + snapshot.
    deposit: {
      type: new Schema(
        {
          amount: { type: Number, required: true, min: 0 },
          bookingFee: { type: Number, required: true, min: 0 },
          totalCharge: { type: Number, required: true, min: 0 },
          payableOnSite: { type: Number, required: true, min: 0 },
        },
        { _id: false },
      ),
      default: null,
    },
    policyAcceptedAt: { type: Date, default: null },
    acceptedPolicies: {
      type: [
        new Schema(
          {
            serviceId: { type: Schema.Types.ObjectId, ref: 'Service', required: true },
            policy: { type: cancellationPolicySchema, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // Financial Adjustments — the single source of truth for every money event.
    financialAdjustments: {
      type: [financialAdjustmentSchema],
      default: [],
    },
    rescheduleCount: { type: Number, default: 0, min: 0 },
    maxReschedules: { type: Number, default: 3, min: -1, max: 50 },
  },
  { timestamps: true },
);

/**
 * Always keep the absolute instants in sync with date + start/endTime so the
 * auto-complete query can compare against `endAt` directly.
 */
reservationSchema.pre('validate', function (next) {
  const doc = this as unknown as IReservation;
  if (doc.date && doc.startTime) doc.startAt = iranWallClockToUtc(doc.date, doc.startTime);
  if (doc.date && doc.endTime) doc.endAt = iranWallClockToUtc(doc.date, doc.endTime);
  next();
});

// Helps the auto-complete bulk query (status + endAt range).
reservationSchema.index({ status: 1, endAt: 1 });
reservationSchema.index({ status: 1, startAt: 1 });
// Helps the quick-rebook aggregation (a customer's completed history).
reservationSchema.index({ customerId: 1, status: 1 });
// Availability lookups filter by stylist + exact/range day + status — without
// this, every slot lookup does a collection scan (slow under load).
reservationSchema.index({ stylistId: 1, date: 1, status: 1 });
// Past reservations query (customer view) — sorted by startAt descending.
reservationSchema.index({ customerId: 1, startAt: -1 });

export const Reservation = model<IReservation>('Reservation', reservationSchema);
