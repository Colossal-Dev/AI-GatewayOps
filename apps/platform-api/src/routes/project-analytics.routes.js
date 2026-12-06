import { Router } from "express";
import * as analyticsController from "../controllers/analytics.controller.js";

const router = Router({ mergeParams: true });

router.get("/overview", analyticsController.getProjectAnalytics);

export default router;
