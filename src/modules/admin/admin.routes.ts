import { Router } from 'express';
import * as controller from './admin.controller';
import * as blogController from '../blog/blog.controller';
import { validate } from '../../middlewares/validate';
import { authenticate } from '../../middlewares/auth';
import { requireAdmin } from '../../middlewares/requireAdmin';
import { rateLimit } from '../../middlewares/rateLimit';
import { asyncHandler } from '../../utils/asyncHandler';
import { createUploader } from '../../middlewares/upload';
import {
  createBlogSchema,
  updateBlogSchema,
  blogIdSchema,
  listBlogSchema,
} from '../blog/blog.validators';
import {
  idParamsSchema,
  listUsersSchema,
  setUserStatusSchema,
  updateUserSchema,
  listReservationsSchema,
  cancelReservationSchema,
  listSalonsSchema,
  listStylistsSchema,
  promoteSchema,
  stylistIdParamsSchema,
  paginationSchema,
  listVerificationsSchema,
  rejectVerificationSchema,
  stylistDocumentSchema,
  listForeignApprovalsSchema,
  rejectForeignSchema,
  listSmsLogsSchema,
  listReviewsSchema,
  rejectReviewSchema,
  idWithMessageSchema,
  sendMessageSchema,
  deleteImageSchema,
  deletePortfolioImageSchema,
  createCategorySchema,
  updateCategorySchema,
  createServiceSchema,
  updateServiceSchema,
  adminUpdateSalonSchema,
  setSalonStatusSchema,
  adminWalletAdjustSchema,
  setStylistAcceptingSchema,
  setStylistStatusSchema,
  setStylistUsernameSchema,
  setStylistSmsCampaignSchema,
  setStylistPlanSchema,
  setStylistCancellationPolicySchema,
  setStylistFreelanceLocationSchema,
  addPromotionSchema,
  removePromotionSchema,
  reservationAnalyticsSchema,
  socialReportsSchema,
  socialPostsSchema,
  socialStoriesSchema,
  removeContentSchema,
  banSocialSchema,
  profileEditsSchema,
  rejectProfileEditSchema,
  setDebtLockSchema,
  clearDebtSchema,
  stylistServiceIdParamsSchema,
  addStylistServiceSchema,
  updateStylistServiceAdminSchema,
  removeStylistServiceSchema,
  stylistServicesParamsSchema,
} from './admin.validators';
import { creditSettingsUpdateSchema, adminCreditAdjustSchema, adminListSchema } from '../credit/credit.validators';
import * as creditAdminController from '../credit/credit.admin.controller';
import * as couponController from '../coupon/coupon.controller';
import {
  createCouponSchema,
  updateCouponSchema,
  couponIdParamsSchema,
  setCouponStatusSchema,
  listCouponsSchema,
} from '../coupon/coupon.validators';
import * as advertisementController from '../advertisement/advertisement.controller';
import {
  createAdvertisementSchema,
  updateAdvertisementSchema,
  advertisementIdParamsSchema,
  setAdvertisementStatusSchema,
  listAdvertisementsSchema,
} from '../advertisement/advertisement.validators';

/**
 * Admin (support) area. EVERY route is guarded by `authenticate` → `requireAdmin`
 * (role 'admin') and a rate limiter. Completely separate from user-facing routes.
 */
export const adminRouter = Router();
adminRouter.use(authenticate, requireAdmin, rateLimit({ windowMs: 60_000, max: 120, key: 'admin' }));

// ── Read ──
adminRouter.get('/reports', asyncHandler(controller.reports));
adminRouter.get('/pending-counts', asyncHandler(controller.pendingCounts));
adminRouter.get('/analytics/reservations', validate(reservationAnalyticsSchema), asyncHandler(controller.reservationAnalytics));
adminRouter.get('/users', validate(listUsersSchema), asyncHandler(controller.listUsers));
adminRouter.get('/users/stylists.xlsx', asyncHandler(controller.exportStylistContacts));
adminRouter.get('/users/customers.xlsx', asyncHandler(controller.exportCustomerContacts));
adminRouter.get('/users/:id', validate(idParamsSchema), asyncHandler(controller.getUser));
adminRouter.post('/users/:id/impersonate', validate(idParamsSchema), asyncHandler(controller.impersonateUser));
adminRouter.get('/reservations', validate(listReservationsSchema), asyncHandler(controller.listReservations));
adminRouter.get('/reservations/:id', validate(idParamsSchema), asyncHandler(controller.getReservation));
adminRouter.get('/salons', validate(listSalonsSchema), asyncHandler(controller.listSalons));
adminRouter.get('/stylists', validate(listStylistsSchema), asyncHandler(controller.listStylists));
adminRouter.get('/verifications', validate(listVerificationsSchema), asyncHandler(controller.listVerifications));
adminRouter.get('/foreign-approvals', validate(listForeignApprovalsSchema), asyncHandler(controller.listForeignApprovals));
// Stream a stylist's national-ID image for review (admin-only; private).
adminRouter.get('/stylists/:id/documents/:side', validate(stylistDocumentSchema), asyncHandler(controller.getStylistDocument));
// Stream a foreign user's passport image for review (admin-only; private).
adminRouter.get('/users/:id/passport-image', validate(idParamsSchema), asyncHandler(controller.getUserPassport));
adminRouter.get('/audit-logs', validate(paginationSchema), asyncHandler(controller.auditLogs));
adminRouter.get('/sms-logs', validate(listSmsLogsSchema), asyncHandler(controller.smsLogs));
adminRouter.get('/reviews', validate(listReviewsSchema), asyncHandler(controller.listReviews));
adminRouter.get('/message-templates', asyncHandler(controller.messageTemplates));
// Service catalogue (categories + services) — read.
adminRouter.get('/catalogue', asyncHandler(controller.listCatalogue));
adminRouter.get('/salons/:id', validate(idParamsSchema), asyncHandler(controller.getSalon));

// ── Write (conservative; audited) ──
adminRouter.patch('/users/:id/status', validate(setUserStatusSchema), asyncHandler(controller.setUserStatus));
adminRouter.patch('/users/:id', validate(updateUserSchema), asyncHandler(controller.updateUser));
// Permanent account deletion (personal data only; shared bookings/reviews stay).
adminRouter.delete('/users/:id', validate(idParamsSchema), asyncHandler(controller.deleteUser));
adminRouter.post('/messages', validate(sendMessageSchema), asyncHandler(controller.sendMessage));
adminRouter.delete('/users/:id/profile-photo', validate(deleteImageSchema), asyncHandler(controller.deleteProfilePhoto));
adminRouter.delete('/users/:id/portfolio/:imageId', validate(deletePortfolioImageSchema), asyncHandler(controller.deletePortfolioItem));
adminRouter.post('/reservations/:id/cancel', validate(cancelReservationSchema), asyncHandler(controller.cancelReservation));
adminRouter.post('/stylists/:id/promote', validate(promoteSchema), asyncHandler(controller.promote));
adminRouter.post('/stylists/:id/unpromote', validate(stylistIdParamsSchema), asyncHandler(controller.unpromote));
// Promotions (general or category-targeted) — source of truth for ranking.
adminRouter.get('/promotions', asyncHandler(controller.listPromotions));
adminRouter.post('/stylists/:id/promotions', validate(addPromotionSchema), asyncHandler(controller.addPromotion));
adminRouter.delete('/stylists/:id/promotions/:promotionId', validate(removePromotionSchema), asyncHandler(controller.removePromotion));

// ── Social moderation (audited) ──
adminRouter.get('/social/reports', validate(socialReportsSchema), asyncHandler(controller.socialReports));
adminRouter.get('/social/posts', validate(socialPostsSchema), asyncHandler(controller.socialPosts));
adminRouter.get('/social/posts/:id', validate(idParamsSchema), asyncHandler(controller.socialPostDetail));
adminRouter.get('/social/stories', validate(socialStoriesSchema), asyncHandler(controller.socialStories));
adminRouter.post('/social/stories/:id/remove', validate(removeContentSchema), asyncHandler(controller.removeSocialStory));
adminRouter.post('/social/posts/:id/remove', validate(removeContentSchema), asyncHandler(controller.removeSocialPost));
adminRouter.post('/social/comments/:id/remove', validate(removeContentSchema), asyncHandler(controller.removeSocialComment));
adminRouter.post('/users/:id/ban-social', validate(banSocialSchema), asyncHandler(controller.banSocial));
adminRouter.post('/users/:id/unban-social', validate(idParamsSchema), asyncHandler(controller.unbanSocial));

// ── Profile name-edit review (audited) ──
adminRouter.get('/profile-edits', validate(profileEditsSchema), asyncHandler(controller.profileEdits));
adminRouter.post('/profile-edits/:id/approve', validate(idParamsSchema), asyncHandler(controller.approveProfileEdit));
adminRouter.post('/profile-edits/:id/reject', validate(rejectProfileEditSchema), asyncHandler(controller.rejectProfileEdit));
adminRouter.post('/stylists/:id/verify', validate(idWithMessageSchema), asyncHandler(controller.verifyStylist));
adminRouter.post('/stylists/:id/reject-verification', validate(rejectVerificationSchema), asyncHandler(controller.rejectVerification));
adminRouter.post('/users/:id/approve-foreign', validate(idWithMessageSchema), asyncHandler(controller.approveForeign));
adminRouter.post('/users/:id/reject-foreign', validate(rejectForeignSchema), asyncHandler(controller.rejectForeign));
adminRouter.post('/reviews/:id/approve', validate(idWithMessageSchema), asyncHandler(controller.approveReview));
adminRouter.post('/reviews/:id/reject', validate(rejectReviewSchema), asyncHandler(controller.rejectReview));

// ── Service catalogue management (audited) ──
adminRouter.post('/categories', validate(createCategorySchema), asyncHandler(controller.createCategory));
adminRouter.patch('/categories/:id', validate(updateCategorySchema), asyncHandler(controller.updateCategory));
adminRouter.delete('/categories/:id', validate(idParamsSchema), asyncHandler(controller.deleteCategory));
adminRouter.post('/services', validate(createServiceSchema), asyncHandler(controller.createService));
adminRouter.patch('/services/:id', validate(updateServiceSchema), asyncHandler(controller.updateService));
adminRouter.delete('/services/:id', validate(idParamsSchema), asyncHandler(controller.deleteService));

// ── Salon management (audited) ──
adminRouter.patch('/salons/:id', validate(adminUpdateSalonSchema), asyncHandler(controller.updateSalon));
adminRouter.patch('/salons/:id/status', validate(setSalonStatusSchema), asyncHandler(controller.setSalonStatus));

// ── Wallet manual adjust (audited) ──
adminRouter.post('/users/:id/wallet/adjust', validate(adminWalletAdjustSchema), asyncHandler(controller.adjustWallet));

// ── Debt management (audited) ──
adminRouter.post('/users/:id/debt/lock', validate(setDebtLockSchema), asyncHandler(controller.setDebtLock));
adminRouter.post('/users/:id/debt/clear', validate(clearDebtSchema), asyncHandler(controller.clearDebt));

// ── Act-on-behalf (audited) ──
adminRouter.patch('/stylists/:id/accepting', validate(setStylistAcceptingSchema), asyncHandler(controller.setStylistAccepting));
// Set a stylist's status (draft / active) — for onboarding lifecycle (audited).
adminRouter.patch('/stylists/:id/status', validate(setStylistStatusSchema), asyncHandler(controller.setStylistStatus));
// Set/change a stylist's username (audited).
adminRouter.patch('/stylists/:id/username', validate(setStylistUsernameSchema), asyncHandler(controller.setStylistUsername));
// Enable/disable the paid SMS discount-campaign plan for a stylist (audited).
adminRouter.post('/stylists/:id/sms-campaign', validate(setStylistSmsCampaignSchema), asyncHandler(controller.setStylistSmsCampaign));
// Set a stylist's subscription plan tier (free/silver/gold); syncs SMS gate (audited).
adminRouter.post('/stylists/:id/plan', validate(setStylistPlanSchema), asyncHandler(controller.setStylistPlan));
// Set/clear a stylist's cancellation policy (admin override; audited).
adminRouter.put(
  '/stylists/:id/cancellation-policy',
  validate(setStylistCancellationPolicySchema),
  asyncHandler(controller.setStylistCancellationPolicy),
);
// Update a freelancer stylist's map marker location (audited).
adminRouter.put(
  '/stylists/:id/location',
  validate(setStylistFreelanceLocationSchema),
  asyncHandler(controller.setStylistFreelanceLocation),
);

// ── Platform coupon management (Shuneh-funded; audited) ──
adminRouter.get('/coupons', validate(listCouponsSchema), asyncHandler(couponController.list));
adminRouter.post('/coupons', validate(createCouponSchema), asyncHandler(couponController.create));
adminRouter.post('/coupons/sms-preview', validate(createCouponSchema), asyncHandler(couponController.smsPreview));
adminRouter.patch('/coupons/:id', validate(updateCouponSchema), asyncHandler(couponController.update));
adminRouter.patch('/coupons/:id/status', validate(setCouponStatusSchema), asyncHandler(couponController.setStatus));
adminRouter.delete('/coupons/:id', validate(couponIdParamsSchema), asyncHandler(couponController.remove));

// ── Advertisement management (audited) ──
const advertisementUpload = createUploader('ads');
adminRouter.get('/ads', validate(listAdvertisementsSchema), asyncHandler(advertisementController.adminList));
adminRouter.post('/ads', validate(createAdvertisementSchema), asyncHandler(advertisementController.create));
adminRouter.post(
  '/ads/image',
  advertisementUpload.single('image'),
  asyncHandler(advertisementController.uploadImage),
);
adminRouter.patch('/ads/:id', validate(updateAdvertisementSchema), asyncHandler(advertisementController.update));
adminRouter.patch(
  '/ads/:id/status',
  validate(setAdvertisementStatusSchema),
  asyncHandler(advertisementController.setStatus),
);
adminRouter.delete('/ads/:id', validate(advertisementIdParamsSchema), asyncHandler(advertisementController.remove));

// ── Blog management (audited) ──
const blogCoverUpload = createUploader('blog');
adminRouter.get('/blog', validate(listBlogSchema), asyncHandler(blogController.adminList));
adminRouter.post('/blog', validate(createBlogSchema), asyncHandler(blogController.create));
adminRouter.post('/blog/cover', blogCoverUpload.single('image'), asyncHandler(blogController.uploadCover));
adminRouter.get('/blog/:id', validate(blogIdSchema), asyncHandler(blogController.adminGet));
adminRouter.patch('/blog/:id', validate(updateBlogSchema), asyncHandler(blogController.update));
adminRouter.delete('/blog/:id', validate(blogIdSchema), asyncHandler(blogController.remove));

// ── Profile photo upload (audited) ──
const profilePhotoUpload = createUploader('profile');
adminRouter.post(
  '/users/:id/profile-photo',
  validate(idParamsSchema),
  profilePhotoUpload.single('photo'),
  asyncHandler(controller.uploadProfilePhoto),
);

// ── Credit system management (audited) ──
adminRouter.get('/credits/settings', asyncHandler(creditAdminController.getSettings));
adminRouter.put('/credits/settings', validate(creditSettingsUpdateSchema), asyncHandler(creditAdminController.updateSettings));
adminRouter.get('/credits/users', validate(adminListSchema), asyncHandler(creditAdminController.listUsers));
adminRouter.get('/credits/users/:id/history', validate(adminListSchema), asyncHandler(creditAdminController.listUserHistory));
adminRouter.post('/credits/users/:id/adjust', validate(adminCreditAdjustSchema), asyncHandler(creditAdminController.adjustCredit));
adminRouter.get('/credits/transactions', validate(adminListSchema), asyncHandler(creditAdminController.listAllTransactions));

// ── Stylist service management (audited) ──
adminRouter.get('/stylists/:stylistId/services', validate(stylistServicesParamsSchema), asyncHandler(controller.listStylistServices));
adminRouter.post('/stylists/:stylistId/services', validate(addStylistServiceSchema), asyncHandler(controller.addStylistService));
adminRouter.patch('/stylists/:stylistId/services/:serviceId', validate(updateStylistServiceAdminSchema), asyncHandler(controller.updateStylistService));
adminRouter.delete('/stylists/:stylistId/services/:serviceId', validate(removeStylistServiceSchema), asyncHandler(controller.removeStylistService));
