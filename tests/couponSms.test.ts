import { Types } from "mongoose";
import { config } from "../src/config/env";
import { Coupon } from "../src/models/Coupon";
import { CouponSmsDelivery } from "../src/models/CouponSmsDelivery";
import { User } from "../src/models/User";
import { couponSmsText, previewCouponSms, sendQueuedCouponSms } from "../src/modules/coupon/coupon.sms";
import { customerContactFilter } from "../src/modules/customer/customer.contacts";
import { smsProvider } from "../src/utils/sms";

afterEach(() => jest.restoreAllMocks());

const offer = {
  code: "WELCOME",
  type: "percentage" as const,
  value: 20,
  validUntil: "2027-01-30",
  newCustomersOnly: true,
};

function leanQuery<T>(value: T) {
  return {
    sort() { return this; },
    select() { return this; },
    limit() { return this; },
    lean: async () => value,
  };
}

it("previews the same text and audience filter used by coupon campaigns", async () => {
  const count = jest.spyOn(User, "countDocuments").mockResolvedValue(24);
  const preview = await previewCouponSms(offer);
  expect(preview.recipients).toBe(24);
  expect(count).toHaveBeenCalledWith(customerContactFilter());
  expect(customerContactFilter().phone.$nin).toContain("+989100000012");
  expect(customerContactFilter().phone.$nin).toContain("+989100000013");
  expect(preview.message).toBe(couponSmsText(offer));
  expect(preview.message).toContain("فقط برای اولین رزرو");
  expect(preview.message).toContain("مهلت استفاده تا");
  expect(preview.message.endsWith("https://shuneh.ir/")).toBe(true);
});

it("makes one send attempt for a claimed recipient across repeated queue runs", async () => {
  const original = {
    smsDriver: config.smsDriver,
    limoSmsApiKey: config.limoSmsApiKey,
    limoSmsSenderNumber: config.limoSmsSenderNumber,
  };
  Object.assign(config, { smsDriver: "limosms", limoSmsApiKey: "test", limoSmsSenderNumber: "test" });

  try {
    const now = new Date();
    const coupon = { ...offer, _id: new Types.ObjectId(), smsQueuedAt: now, validUntil: null };
    const user = { _id: new Types.ObjectId(), phone: "09120000000" };
    jest.spyOn(CouponSmsDelivery, "init").mockResolvedValue(CouponSmsDelivery as never);
    const findCoupon = jest.spyOn(Coupon, "findOne").mockReturnValue(leanQuery(coupon) as never);
    const findUsers = jest.spyOn(User, "find").mockReturnValue(leanQuery([user]) as never);
    jest.spyOn(Coupon, "updateOne").mockResolvedValue({ modifiedCount: 1 } as never);
    const delivery = jest.spyOn(CouponSmsDelivery, "updateOne")
      .mockResolvedValue({ upsertedCount: 0 } as never)
      .mockResolvedValueOnce({ upsertedCount: 1 } as never);
    const send = jest.spyOn(smsProvider, "send").mockResolvedValue("accepted");

    await sendQueuedCouponSms(now);
    await sendQueuedCouponSms(now);

    expect(findCoupon.mock.calls[0][0]).toMatchObject({
      isActive: true,
      $and: expect.arrayContaining([
        { $or: [{ validFrom: null }, { validFrom: { $lte: now } }] },
      ]),
    });
    expect(findUsers).toHaveBeenCalledWith(expect.objectContaining(customerContactFilter()));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(user.phone, couponSmsText(coupon), {
      event: "platform_coupon_campaign",
      singleAttempt: true,
    });
    expect(delivery).toHaveBeenCalledWith(
      { couponId: coupon._id, customerId: user._id },
      { $set: { state: "accepted" } },
    );
  } finally {
    Object.assign(config, original);
  }
});
