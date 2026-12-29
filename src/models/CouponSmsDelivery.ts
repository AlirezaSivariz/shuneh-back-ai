import { model, Schema, Types } from 'mongoose';

export type CouponSmsState = 'accepted' | 'failed' | 'unknown';

interface CouponSmsDeliveryRecord {
  couponId: Types.ObjectId;
  customerId: Types.ObjectId;
  state: CouponSmsState;
}

const schema = new Schema<CouponSmsDeliveryRecord>({
  couponId: { type: Schema.Types.ObjectId, required: true },
  customerId: { type: Schema.Types.ObjectId, required: true },
  state: { type: String, enum: ['accepted', 'failed', 'unknown'], required: true },
}, { timestamps: true });

schema.index({ couponId: 1, customerId: 1 }, { unique: true });

export const CouponSmsDelivery = model('CouponSmsDelivery', schema);
