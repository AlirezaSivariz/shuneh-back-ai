import { api, auth, createCustomer, createStylist, futureDate } from './helpers';
import { ProfileAnnouncement } from '../src/models/ProfileAnnouncement';
import { StylistProfile } from '../src/models/StylistProfile';

const day = (n: number) => futureDate(n);
const iso = (d: Date) => d.toISOString();
const inHours = (h: number) => iso(new Date(Date.now() + h * 3600000));

function validPayload(key: string, serviceId: string, extra: Record<string, unknown> = {}) {
  const base: Record<string, Record<string, unknown>> = {
    GUARANTEE: { serviceId, duration: 7, repair: 'ترمیم رایگان' },
    BIRTHDAY: { reward: 'درصد تخفیف', serviceId, pct: 20, period: 'روز تولد' },
    REFERRAL: { ref: 10, friend: 5, serviceId },
    EVENT: { name: 'جشن سالن', event: day(5), start: '16:00', end: '20:00', place: 'تهران' },
    DISCOUNT: { offer: 'تخفیف ویژه', unit: 'درصد', amount: 20, serviceId, from: day(1), to: day(10) },
    VACATION: { from: day(2), back: day(9) },
    WORKING_HOURS: {
      days: ['شنبه', 'دوشنبه'], start: '10:00', end: '19:00',
      from: day(1), term: 'موقت', to: day(12),
    },
    FREE_SERVICE: { free: 'اصلاح فرم', condition: 'با هر رزرو' },
    IMPORTANT: {},
    CUSTOM: { symbol: 'star' },
  };
  return {
    templateKey: key,
    data: base[key],
    title: '',
    body: '',
    manualTitle: false,
    manualBody: false,
    pin: false,
    state: 'live',
    ...extra,
  };
}

describe('Smart profile announcements', () => {
  it('publishes all 10 templates with deterministic Persian copy and explicit public DTOs', async () => {
    const s = await createStylist();
    const keys = [
      'GUARANTEE', 'BIRTHDAY', 'REFERRAL', 'EVENT', 'DISCOUNT',
      'VACATION', 'WORKING_HOURS', 'FREE_SERVICE', 'IMPORTANT', 'CUSTOM',
    ];
    for (const key of keys) {
      const body =
        key === 'IMPORTANT' || key === 'CUSTOM'
          ? {
              ...validPayload(key, s.serviceIds[0]),
              title: 'اطلاعیه ویژه',
              body: 'متن دلخواه مشتریان',
              manualTitle: true,
              manualBody: true,
            }
          : validPayload(key, s.serviceIds[0]);
      const res = await api().post('/stylist/announcements').set(...auth(s.token)).send(body);
      expect(res.status).toBe(201);
      const created = res.body.data.announcement;
      expect(created.templateKey).toBe(key);
      expect(created.status).toBe('active');
      expect(created.title.length).toBeGreaterThan(0);
      expect(created.body.length).toBeGreaterThan(0);
      if (!['EVENT', 'CUSTOM', 'IMPORTANT', 'FREE_SERVICE'].includes(key)) {
        expect(/[۰-۹]/.test(JSON.stringify(created))).toBe(true);
      }
      if (['EVENT', 'DISCOUNT', 'VACATION', 'WORKING_HOURS'].includes(key)) {
        expect(created.autoExpiresAt).toBeTruthy();
        expect(created.expiresAt).toBe(created.autoExpiresAt);
      }
      if (key === 'GUARANTEE') {
        expect(created.data.serviceLabel).toBeTruthy();
        expect(created.title).toContain('۷');
      }
    }

    const pub = await api().get(`/stylists/${s.id}/announcements`);
    expect(pub.status).toBe(200);
    expect(pub.body.data.total).toBe(10);
    for (const item of pub.body.data.items) {
      expect(Object.keys(item).sort()).toEqual([
        'body', 'color', 'eventDate', 'eventEnd', 'eventStart', 'expiresAt',
        'icon', 'id', 'pin', 'place', 'publishAt', 'templateKey', 'title',
      ]);
      expect(item).not.toHaveProperty('data');
      expect(item).not.toHaveProperty('manualTitle');
      expect(item).not.toHaveProperty('state');
      expect(item).not.toHaveProperty('revisionOf');
    }
  });

  it('saves incomplete drafts, edits them, and publishes only after validation', async () => {
    const s = await createStylist();
    const draft = await api().post('/stylist/announcements').set(...auth(s.token)).send({
      templateKey: 'DISCOUNT',
      data: { offer: 'پیشنهاد' },
      state: 'draft',
    });
    expect(draft.status).toBe(201);
    const id = draft.body.data.announcement.id;
    expect(draft.body.data.announcement.status).toBe('draft');
    expect((await api().get(`/stylists/${s.id}/announcements`)).body.data.total).toBe(0);

    const bad = await api().patch(`/stylist/announcements/${id}`).set(...auth(s.token)).send({
      state: 'live',
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/[؀-ۿ]/);

    const published = await api().patch(`/stylist/announcements/${id}`).set(...auth(s.token)).send({
      ...validPayload('DISCOUNT', 'all'),
      state: 'live',
    });
    expect(published.status).toBe(200);
    expect(published.body.data.announcement.id).toBe(id);
    expect(published.body.data.announcement.status).toBe('active');
    expect((await api().get(`/stylists/${s.id}/announcements`)).body.data.total).toBe(1);
  });

  it('keeps independent manual overrides and warns through autoTitle/autoBody', async () => {
    const s = await createStylist();
    const res = await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('GUARANTEE', s.serviceIds[0], {
        title: 'عنوان دستی من',
        body: 'متن دستی من',
        manualTitle: true,
        manualBody: true,
      }),
    );
    const a = res.body.data.announcement;
    expect(a.title).toBe('عنوان دستی من');
    expect(a.body).toBe('متن دستی من');
    expect(a.autoTitle).toContain('۷');
    expect(a.autoBody).toContain('ترمیم رایگان');

    const regen = await api().patch(`/stylist/announcements/${a.id}`).set(...auth(s.token)).send({ state: 'live' });
    // Published items are edited via revisions, not direct patch.
    expect(regen.status).toBe(409);
  });

  it('protects prior public content during scheduled edits and replaces at due instant', async () => {
    const s = await createStylist();
    const original = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { title: 'نسخه اول', manualTitle: true }),
    )).body.data.announcement;

    const scheduled = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', {
        revisionOf: original.id,
        publishAt: inHours(24),
        title: 'نسخه دوم',
        manualTitle: true,
      }),
    )).body.data.announcement;
    expect(scheduled.status).toBe('scheduled');
    expect(scheduled.revisionOf).toBe(original.id);

    const before = await api().get(`/stylists/${s.id}/announcements`);
    expect(before.body.data.total).toBe(1);
    expect(before.body.data.items[0].id).toBe(original.id);
    expect(before.body.data.items[0].title).toBe('نسخه اول');

    // Simulate the scheduled instant arriving (UTC instant stored server-side).
    await ProfileAnnouncement.updateOne(
      { _id: scheduled.id },
      { $set: { publishAt: new Date(Date.now() - 1000) } },
    );
    const after = await api().get(`/stylists/${s.id}/announcements`);
    expect(after.body.data.total).toBe(1);
    expect(after.body.data.items[0].id).toBe(original.id);
    expect(after.body.data.items[0].title).toBe('نسخه دوم');
  });

  it('applies immediate revision replacement onto the published document', async () => {
    const s = await createStylist();
    const original = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { title: 'قبل', manualTitle: true }),
    )).body.data.announcement;
    const updated = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', {
        revisionOf: original.id,
        title: 'بعد',
        manualTitle: true,
      }),
    )).body.data.announcement;
    expect(updated.id).toBe(original.id);
    expect(updated.title).toBe('بعد');
    const pub = await api().get(`/stylists/${s.id}/announcements`);
    expect(pub.body.data.total).toBe(1);
    expect(pub.body.data.items[0].title).toBe('بعد');
  });

  it('atomically replaces active pins and resolves scheduled pins only when due deterministically', async () => {
    const s = await createStylist();
    const a = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { pin: true }),
    )).body.data.announcement;
    const b = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { pin: true }),
    )).body.data.announcement;
    let pub = await api().get(`/stylists/${s.id}/announcements`);
    expect(pub.body.data.items[0].id).toBe(b.id);
    expect(pub.body.data.items.filter((i: { pin: boolean }) => i.pin)).toHaveLength(1);
    expect((await api().get('/stylist/announcements').set(...auth(s.token))).body.data.items
      .filter((i: { pin: boolean }) => i.pin)).toHaveLength(1);

    // Scheduled pin must NOT displace the active pin before due.
    const c = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { pin: true, publishAt: inHours(12) }),
    )).body.data.announcement;
    pub = await api().get(`/stylists/${s.id}/announcements`);
    expect(pub.body.data.items[0].id).toBe(b.id);
    expect(pub.body.data.items.find((i: { id: string }) => i.id === c.id)).toBeUndefined();

    // Once due, the deterministic tie-break (latest publishAt, then _id desc) picks it.
    await ProfileAnnouncement.updateOne({ _id: c.id }, { $set: { publishAt: new Date() } });
    pub = await api().get(`/stylists/${s.id}/announcements`);
    expect(pub.body.data.items[0].id).toBe(c.id);
    expect(pub.body.data.items.filter((i: { pin: boolean }) => i.pin)).toHaveLength(1);
    const ownerAfter = await api().get('/stylist/announcements').set(...auth(s.token));
    expect(ownerAfter.body.data.items.find((i: { id: string }) => i.id === a.id).pin).toBe(false);
  });

  it('expires automatically from UTC instants without client timers', async () => {
    const s = await createStylist();
    const created = (await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('DISCOUNT', 'all'),
    )).body.data.announcement;
    expect(created.status).toBe('active');
    await ProfileAnnouncement.updateOne(
      { _id: created.id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    const pub = await api().get(`/stylists/${s.id}/announcements`);
    expect(pub.body.data.total).toBe(0);
    const owner = await api().get('/stylist/announcements').set(...auth(s.token));
    expect(owner.body.data.items[0].status).toBe('expired');
    expect(owner.body.data.counts.expired).toBe(1);
  });

  it('enforces role authorization, ownership and service ownership validations', async () => {
    const s1 = await createStylist();
    const s2 = await createStylist();
    const customer = await createCustomer();

    expect((await api().get('/stylist/announcements').set(...auth(customer.token))).status).toBe(403);
    const owned = (await api().post('/stylist/announcements').set(...auth(s1.token)).send(
      validPayload('FREE_SERVICE', 'all'),
    )).body.data.announcement;

    expect((await api().get(`/stylist/announcements/${owned.id}`).set(...auth(s2.token))).status).toBe(404);
    expect((await api().post(`/stylist/announcements/${owned.id}/pin`).set(...auth(s2.token)).send({ pin: true })).status).toBe(404);
    expect((await api().delete(`/stylist/announcements/${owned.id}`).set(...auth(s2.token))).status).toBe(404);

    const catalogue = (await api().get('/services').set(...auth(s2.token))).body.data.categories;
    const foreignServiceId: string = catalogue
      .flatMap((c: { services: { id: string }[] }) => c.services.map((sv) => sv.id))
      .find((id: string) => !s2.serviceIds.includes(id));
    const badService = await api().post('/stylist/announcements').set(...auth(s2.token)).send(
      validPayload('GUARANTEE', foreignServiceId),
    );
    expect(badService.status).toBe(400);
    expect(badService.body.error.code).toBe('INVALID_SERVICE');

    const badNumbers = await api().post('/stylist/announcements').set(...auth(s1.token)).send(
      validPayload('REFERRAL', 'all', { data: { ref: 101, friend: 5, serviceId: 'all' } }),
    );
    expect(badNumbers.status).toBe(400);

    const badOrder = await api().post('/stylist/announcements').set(...auth(s1.token)).send(
      validPayload('VACATION', 'all', { data: { from: day(9), back: day(2) } }),
    );
    expect(badOrder.status).toBe(400);

    const badPublish = await api().post('/stylist/announcements').set(...auth(s1.token)).send(
      validPayload('FREE_SERVICE', 'all', { publishAt: inHours(-1) }),
    );
    expect(badPublish.status).toBe(400);

    const badExpiry = await api().post('/stylist/announcements').set(...auth(s1.token)).send(
      validPayload('DISCOUNT', 'all', { expiresAt: iso(new Date(Date.now() + 40 * 86400000)) }),
    );
    expect(badExpiry.status).toBe(400);
  });

  it('supports filters, duplicate, turn off and delete including pending revisions', async () => {
    const s = await createStylist();
    await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { pin: true }),
    );
    const draft = (await api().post('/stylist/announcements').set(...auth(s.token)).send({
      templateKey: 'IMPORTANT', data: {}, state: 'draft',
    })).body.data.announcement;
    const dup = (await api().post(`/stylist/announcements/${draft.id}/duplicate`)
      .set(...auth(s.token))).body.data.announcement;
    expect(dup.id).not.toBe(draft.id);
    expect(dup.status).toBe('draft');
    expect(dup.pin).toBe(false);

    const filtered = await api().get('/stylist/announcements?status=draft').set(...auth(s.token));
    expect(filtered.body.data.items).toHaveLength(2);
    expect(filtered.body.data.counts.active).toBe(1);

    const off = await api().post(`/stylist/announcements/${draft.id}/off`).set(...auth(s.token));
    expect(off.status).toBe(400); // drafts cannot be turned off
    const activeId = filtered.body.data.counts;
    expect(activeId).toBeTruthy();

    const live = (await api().get('/stylist/announcements?status=active').set(...auth(s.token)))
      .body.data.items[0];
    await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('FREE_SERVICE', 'all', { revisionOf: live.id, publishAt: inHours(10) }),
    );
    const turnedOff = await api().post(`/stylist/announcements/${live.id}/off`).set(...auth(s.token));
    expect(turnedOff.body.data.announcement.status).toBe('off');
    expect((await api().get(`/stylists/${s.id}/announcements`)).body.data.total).toBe(0);
    // Pending revision was cancelled with the base.
    expect(await ProfileAnnouncement.countDocuments({ revisionOf: live.id, state: 'live' })).toBe(0);

    const deleted = await api().delete(`/stylist/announcements/${dup.id}`).set(...auth(s.token));
    expect(deleted.body.data.deleted).toBe(true);
  });

  it('resolves public announcements by username slug', async () => {
    const s = await createStylist();
    const username = 'test-announcements-user';
    await StylistProfile.updateOne({ userId: s.id }, { $set: { username } });
    await api().post('/stylist/announcements').set(...auth(s.token)).send(
      validPayload('IMPORTANT', 'all', {
        title: 'اطلاعیه', body: 'متن اطلاعیه', manualTitle: true, manualBody: true,
      }),
    );
    const res = await api().get(`/stylists/${username}/announcements`);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(expect.objectContaining({ total: 1 }));
    expect(res.body.data.items[0].title).toBe('اطلاعیه');
    expect(res.body.data.items[0].body).toBe('متن اطلاعیه');
  });
});
