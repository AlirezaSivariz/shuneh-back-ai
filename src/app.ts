import path from "path";
import express, { Application, Request, Response, NextFunction } from "express";
import cors from "cors";
import pinoHttp from "pino-http";
import { nanoid } from "nanoid";
import logger from "./utils/logger";

import { config } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/errorHandler";
import { sendSuccess } from "./utils/response";

import authRoutes from "./modules/auth/auth.routes";
import {
  onboardingRouter,
  meRouter,
} from "./modules/onboarding/onboarding.routes";
import serviceRoutes from "./modules/service/service.routes";
import geoRoutes from "./modules/geo/geo.routes";
import stylistRoutes from "./modules/stylist/stylist.routes";
import stylistsPublicRoutes from "./modules/stylist/public.routes";
import mediaRoutes from "./modules/media/media.routes";
import imageRoutes from "./modules/media/image.routes";
import salonRoutes from "./modules/salon/salon.routes";
import { ownerRouter } from "./modules/salon/owner.routes";
import inviteRoutes from "./modules/invite/invite.routes";
import { adminRouter } from "./modules/admin/admin.routes";
import planRoutes from "./modules/plan/plan.routes";
import blogRoutes from "./modules/blog/blog.routes";
import socialRoutes from "./modules/social/social.routes";
import communityRoutes from "./modules/community/community.routes";
import paymentRoutes from "./modules/payment/payment.routes";
import {
  internalRouter,
  reservationRouter,
} from "./modules/reservation/reservation.routes";
import {
  createCustomerTransactionRoutes,
  createStylistTransactionRoutes,
} from "./modules/transaction/transaction.routes";
import {
  createStylistSettlementRoutes,
  createAdminSettlementRoutes,
} from "./modules/settlement/settlement.routes";
import { createInvoiceRoutes } from "./modules/invoice/invoice.routes";
import {
  createCustomerTicketRoutes,
  createStylistTicketRoutes,
  createAdminTicketRoutes,
} from "./modules/ticket/ticket.routes";
import chatRoutes from "./modules/chat/chat.routes";
import { adminFeatureRouter, userFeatureRouter } from "./modules/feature/feature.routes";
import {
  adminRedirectRouter,
  redirectPublicRouter,
} from "./modules/redirect/redirect.routes";
import bankRoutes from "./modules/bank/bank.routes";
import advertisementRoutes from "./modules/advertisement/advertisement.routes";
import ownerAnnouncementRoutes from "./modules/announcements/announcement.routes";
import publicAnnouncementRoutes from "./modules/announcements/announcement.public.routes";

export function createApp(): Application {
  const app = express();

  // CORS: allowlist from env; falls back to open in development only.
  const corsOrigins = config.corsOrigins;
  app.use(
    cors({
      origin: corsOrigins.length > 0 ? corsOrigins : config.isDev ? true : false,
      credentials: corsOrigins.length > 0,
    }),
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Request ID — every request gets a short unique ID for tracing.
  app.use((req: Request, _res: Response, next: NextFunction) => {
    (req as any).id = nanoid(12);
    next();
  });

  // Structured request/response logging via pino-http.
  // In dev, pretty-prints; in prod, emits JSON for log aggregators.
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as any).id,
      // Skip noisy health-check logs in production.
      autoLogging: {
        ignore: (req) => req.url === "/health",
      },
      // Redact common sensitive fields from logs.
      redact: {
        paths: ["req.headers.authorization", "req.headers.cookie", "req.body.password", "req.body.code"],
        censor: "[REDACTED]",
      },
    }),
  );

  // Static serving of uploaded files (local driver).
  app.use("/uploads", express.static(path.resolve(config.uploadDir)));
  // Stable public image URLs (served from whichever store is active).
  app.use("/images", imageRoutes);

  // Health check.
  app.get("/health", (_req: Request, res: Response) => {
    sendSuccess(res, { status: "ok", env: config.nodeEnv });
  });

  // Feature routes.
  app.use("/auth", authRoutes);
  app.use("/onboarding", onboardingRouter);
  app.use("/me", meRouter);
  app.use("/services", serviceRoutes);
  // Static reference data (provinces/cities) for selects + map.
  app.use("/geo", geoRoutes);
  // Mount the more specific /stylist/media before /stylist so it matches first.
  app.use("/stylist/media", mediaRoutes);
  app.use("/stylist/announcements", ownerAnnouncementRoutes);
  app.use("/stylist", stylistRoutes);
  // Public customer-facing stylist discovery (plural path).
  app.use("/stylists", publicAnnouncementRoutes);
  app.use("/stylists", stylistsPublicRoutes);
  app.use("/salons", salonRoutes);
  // Public SEO blog (published posts).
  app.use("/blog", blogRoutes);
  // Internal social network (feed public; writes gated by plan/auth).
  app.use("/social", socialRoutes);
  // Community Q&A forum (reads public; writes authenticated).
  app.use("/community", communityRoutes);
  app.use("/owner", ownerRouter);
  app.use("/invite", inviteRoutes);
  // Zibal payment gateway: start top-up + public browser callback.
  app.use("/payments", paymentRoutes);
  app.use("/me/transactions", createCustomerTransactionRoutes());
  app.use("/stylist/transactions", createStylistTransactionRoutes());
  app.use("/reservations", reservationRouter);
  // Redirects: public map (storefront edge) + admin management.
  app.use("/redirects", redirectPublicRouter);
  app.use("/admin/redirects", adminRedirectRouter);
  // Public advertising campaigns (optional auth for audience targeting).
  app.use("/ads", advertisementRoutes);
  app.use("/admin", adminRouter);
  app.use("/plans", planRoutes);
  app.use("/stylist/settlements", createStylistSettlementRoutes());
  app.use("/admin/settlements", createAdminSettlementRoutes());
  app.use("/invoices", createInvoiceRoutes());
  app.use("/me/tickets", createCustomerTicketRoutes());
  app.use("/stylist/tickets", createStylistTicketRoutes());
  app.use("/admin/tickets", createAdminTicketRoutes());
  // Direct customer ↔ stylist chat (both sides use the same endpoints).
  app.use("/chat", chatRoutes);
  app.use("/admin/features", adminFeatureRouter);
  app.use("/me", userFeatureRouter);
  app.use("/me", bankRoutes);
  app.use("/internal", internalRouter);

  // 404 + central error handler (must be last).
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
