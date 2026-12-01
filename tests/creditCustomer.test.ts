import {
  api,
  auth,
  createAdmin,
  createCustomer,
  createStylist,
  futureDate,
  login,
  validNationalCode,
} from './helpers';
import { CreditSetting } from '../src/models/CreditSetting';

async function creditBalance(token: string): Promise<number> {
  const res = await api().get('/me/credits').set(...auth(token));
  expect(res.status).toBe(200);
  return res.body.data.balance as number;
}

async function bookWithCredit(
  token: string,
  stylist: { id: string; serviceIds: string[] },
  shunehCreditUsed: number,
) {
  const date = futureDate(2);
  const avail = await api()
    .get(`/stylists/${stylist.id}/availability`)
    .query({ date, serviceIds: stylist.serviceIds.join(',') });
  expect(avail.status).toBe(200);
  const slots = avail.body.data.slots as Array<{ startTime: string }>;
  expect(slots.length).toBeGreaterThan(0);

  const res = await api()
    .post('/reservations')
    .set(...auth(token))
    .send({
      stylistId: stylist.id,
      serviceIds: stylist.serviceIds,
      date,
      startTime: slots[0].startTime,
      shunehCreditUsed,
    });
  expect(res.status).toBe(201);
  return res.body.data.reservation as { id: string; shunehCreditUsed: number | null };
}

describe('Shuneh Credit for customers', () => {
  it('lists a customer with no wallet yet and makes an admin grant visible immediately', async () => {
    const admin = await createAdmin();
    const customer = await createCustomer();

    const before = await api()
      .get('/admin/credits/users')
      .set(...auth(admin.token))
      .query({ search: customer.phone });
    expect(before.status).toBe(200);
    const listed = before.body.data.items.find((u: { userId: string }) => u.userId === customer.id);
    expect(listed).toBeDefined();
    expect(listed.balance).toBe(0);

    const adjust = await api()
      .post(`/admin/credits/users/${customer.id}/adjust`)
      .set(...auth(admin.token))
      .send({ amount: 12_000, description: 'هدیه پشتیبانی' });
    expect(adjust.status).toBe(200);
    expect(adjust.body.data.balance).toBe(12_000);

    expect(await creditBalance(customer.token)).toBe(12_000);

    const history = await api().get('/me/credits/history').set(...auth(customer.token));
    expect(history.status).toBe(200);
    expect(history.body.data.items[0]).toMatchObject({
      amount: 12_000,
      reason: 'admin_adjustment',
    });

    const after = await api()
      .get('/admin/credits/users')
      .set(...auth(admin.token))
      .query({ search: customer.phone });
    expect(after.body.data.items.find((u: { userId: string }) => u.userId === customer.id).balance).toBe(12_000);
  });

  it('posts a wallet top-up to Shuneh Credit and lets the customer spend it at booking', async () => {
    const admin = await createAdmin();
    const customer = await createCustomer();
    const stylist = await createStylist();

    const topup = await api()
      .post(`/admin/users/${customer.id}/wallet/adjust`)
      .set(...auth(admin.token))
      .send({ amount: 8_000, reason: 'جبران خسارت' });
    expect(topup.status).toBe(200);
    expect(topup.body.data.wallet.balance).toBe(8_000);
    expect(topup.body.data.wallet.creditBalance).toBe(8_000);
    expect(await creditBalance(customer.token)).toBe(8_000);

    const reservation = await bookWithCredit(customer.token, stylist, 3_000);
    expect(reservation.shunehCreditUsed).toBe(3_000);
    expect(await creditBalance(customer.token)).toBe(5_000);
  });

  it('works for a customer who registered with another customer’s referral code', async () => {
    const admin = await createAdmin();
    const stylist = await createStylist();
    const referrer = await createCustomer();

    const codeRes = await api().get('/me/referral').set(...auth(referrer.token));
    expect(codeRes.status).toBe(200);
    const code = codeRes.body.data.referralCode as string;

    const refereeAuth = await login();
    const personal = await api()
      .patch('/me/personal')
      .set(...auth(refereeAuth.token))
      .send({
        firstName: 'دعوت',
        lastName: 'شده',
        nationalCode: validNationalCode(77_777_777),
        birthDate: '1990-01-01',
        referralCode: code,
      });
    expect(personal.status).toBe(200);
    await api()
      .post('/onboarding/role')
      .set(...auth(refereeAuth.token))
      .send({ roles: ['customer'] });
    const state = await api().get('/me/state').set(...auth(refereeAuth.token));
    const refereeId = state.body.data.user.id as string;

    expect(await creditBalance(referrer.token)).toBeGreaterThan(0);

    const list = await api()
      .get('/admin/credits/users')
      .set(...auth(admin.token))
      .query({ search: refereeAuth.phone });
    expect(list.status).toBe(200);
    expect(list.body.data.items.some((u: { userId: string }) => u.userId === refereeId)).toBe(true);

    const adjust = await api()
      .post(`/admin/credits/users/${refereeId}/adjust`)
      .set(...auth(admin.token))
      .send({ amount: 15_000, description: 'اعتبار دعوت‌شده' });
    expect(adjust.status).toBe(200);
    expect(await creditBalance(refereeAuth.token)).toBe(15_000);

    const reservation = await bookWithCredit(refereeAuth.token, stylist, 5_000);
    expect(reservation.shunehCreditUsed).toBe(5_000);
    expect(await creditBalance(refereeAuth.token)).toBe(10_000);
  });

  it('keeps granted credit spendable even when automatic earning is paused', async () => {
    const admin = await createAdmin();
    const customer = await createCustomer();
    const stylist = await createStylist();
    await CreditSetting.updateOne({}, { $set: { isEnabled: false } }, { upsert: true });

    const adjust = await api()
      .post(`/admin/credits/users/${customer.id}/adjust`)
      .set(...auth(admin.token))
      .send({ amount: 6_000, description: 'اعتبار دستی' });
    expect(adjust.status).toBe(200);
    expect(await creditBalance(customer.token)).toBe(6_000);

    const reservation = await bookWithCredit(customer.token, stylist, 2_000);
    expect(reservation.shunehCreditUsed).toBe(2_000);
    expect(await creditBalance(customer.token)).toBe(4_000);
  });
});
