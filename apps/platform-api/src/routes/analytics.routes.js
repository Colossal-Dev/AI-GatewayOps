import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import * as analyticsController from "../controllers/analytics.controller.js";

const router = Router();

router.use(authenticate);

router.get("/overview", analyticsController.getOverview);
router.get("/requests", analyticsController.getRequests);
router.get("/status-codes", analyticsController.getStatusCodes);
router.get("/recent-requests", analyticsController.getRecentRequests);

export default router;
