import { Router } from 'express';
import { authenticate, authorize } from '../../middlewares/auth';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as controller from './announcement.controller';
import {
  announcementIdParamsSchema,
  announcementListQuerySchema,
  announcementPinSchema,
  announcementUpdateSchema,
  announcementWriteSchema,
} from './announcement.validators';

/** Owner management endpoints mounted at /stylist/announcements. */
const router = Router();
router.use(authenticate, authorize('stylist'));

router.get('/', validate({ query: announcementListQuerySchema }), asyncHandler(controller.list));
router.post('/', validate({ body: announcementWriteSchema }), asyncHandler(controller.create));
router.get(
  '/:id',
  validate({ params: announcementIdParamsSchema }),
  asyncHandler(controller.get),
);
router.patch(
  '/:id',
  validate({ params: announcementIdParamsSchema, body: announcementUpdateSchema }),
  asyncHandler(controller.update),
);
router.post(
  '/:id/pin',
  validate({ params: announcementIdParamsSchema, body: announcementPinSchema }),
  asyncHandler(controller.pin),
);
router.post(
  '/:id/off',
  validate({ params: announcementIdParamsSchema }),
  asyncHandler(controller.turnOff),
);
router.post(
  '/:id/duplicate',
  validate({ params: announcementIdParamsSchema }),
  asyncHandler(controller.duplicate),
);
router.delete(
  '/:id',
  validate({ params: announcementIdParamsSchema }),
  asyncHandler(controller.remove),
);

export default router;
