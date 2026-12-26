import { Router } from 'express';
import { validate } from '../../middlewares/validate';
import { asyncHandler } from '../../utils/asyncHandler';
import * as controller from './announcement.controller';
import { publicAnnouncementParamsSchema } from './announcement.validators';

/** Customer-facing endpoints mounted at /stylists (resolves id or username). */
const router = Router();

router.get(
  '/:id/announcements',
  validate({ params: publicAnnouncementParamsSchema }),
  asyncHandler(controller.publicList),
);

export default router;
