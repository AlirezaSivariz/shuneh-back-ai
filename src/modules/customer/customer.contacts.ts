import { SEED_COMMUNITY_USERS } from '../../seed/community.data';

const demoPhones = SEED_COMMUNITY_USERS.map((user) => user.phone);

/** Audience shared by the admin Excel export and coupon SMS. */
export function customerContactFilter() {
  return { roles: 'customer', phone: { $nin: demoPhones } };
}
