import { Reservation, type IReservation } from '../../models/Reservation';
import { StylistProfile } from '../../models/StylistProfile';
import { User } from '../../models/User';
import { notificationService } from '../../utils/notification';

const REMINDER_LEAD_MS = 3 * 60 * 60_000;
const REMINDER_GRACE_MS = 10 * 60_000;

export async function sendDueReservationReminders(now = new Date()): Promise<void> {
  const upper = new Date(now.getTime() + REMINDER_LEAD_MS);
  const lower = new Date(upper.getTime() - REMINDER_GRACE_MS);
  const due = await Reservation.find({
    status: 'confirmed',
    startAt: { $gt: lower, $lte: upper },
    $expr: { $ne: [{ $ifNull: ['$reminderClaimedFor', null] }, '$startAt'] },
  }).sort({ startAt: 1 }).limit(200).select('_id startAt').lean();

  for (const candidate of due) {
    // Claim the current slot atomically across workers. A changed slot may qualify again.
    const reservation = await Reservation.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'confirmed',
        startAt: candidate.startAt,
        reminderClaimedFor: { $ne: candidate.startAt },
      },
      { $set: { reminderClaimedFor: candidate.startAt } },
      { new: true, timestamps: false },
    ).select('customerId stylistId startTime').lean();
    if (!reservation) continue;

    const [customer, stylist] = await Promise.all([
      User.findById(reservation.customerId).select('phone').lean(),
      User.findById(reservation.stylistId).select('phone').lean(),
    ]);
    const { startTime } = reservation;
    await Promise.all([
      customer?.phone && notificationService.reservationReminder(customer.phone, { startTime, audience: 'customer' }),
      stylist?.phone && notificationService.reservationReminder(stylist.phone, { startTime, audience: 'stylist' }),
    ]);
  }
}

export async function celebrateFirstStylistReservation(
  reservation: IReservation,
  stylist: { phone: string; firstName?: string | null },
): Promise<void> {
  const confirmedAt = reservation.paidAt ?? reservation.createdAt;
  const olderBooking = await Reservation.exists({
    stylistId: reservation.stylistId,
    _id: { $ne: reservation._id },
    status: { $in: ['confirmed', 'completed', 'cancelled', 'no_show'] },
    paymentStatus: { $ne: 'awaiting' },
    $or: [
      { paidAt: { $lt: confirmedAt } },
      { paidAt: confirmedAt, _id: { $lt: reservation._id } },
      { paidAt: null, createdAt: { $lt: confirmedAt } },
      { paidAt: null, createdAt: confirmedAt, _id: { $lt: reservation._id } },
    ],
  });
  if (olderBooking) return;

  const claim = await StylistProfile.updateOne(
    { userId: reservation.stylistId, firstReservationSmsClaimedAt: null },
    { $set: { firstReservationSmsClaimedAt: new Date() } },
    { timestamps: false },
  );
  if (claim.modifiedCount === 1) {
    await notificationService.firstStylistReservation(stylist.phone, stylist.firstName);
  }
}
