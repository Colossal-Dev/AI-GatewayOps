import { Router } from "express";
import * as analyticsController from "../controllers/analytics.controller.js";

const router = Router({ mergeParams: true });

router.get("/overview", analyticsController.getProjectAnalytics);

router.get("/requests", analyticsController.getProjectRequests);

router.get("/status-codes", analyticsController.getProjectStatusCodes);

router.get("/top-routes", analyticsController.getProjectTopRoutesHandler);
router.get(
  "/recent-requests",
  analyticsController.getProjectRecentRequestsHandler,
);
export default router;
