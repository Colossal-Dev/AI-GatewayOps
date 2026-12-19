import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import validateProjectAccess from "../middleware/validateProjectAccess.js";
import * as projectController from "../controllers/project.controller.js";
import apiKeyRoutes from "./apiKey.routes.js";
import routeRoutes from "./route.routes.js";
import projectAnalyticsRoutes from "./project-analytics.routes.js";
import * as errorExplainerController from "../controllers/error-explainer.controller.js";
import documentationRoutes from "./documentation.routes.js";

const router = Router();

// Enforce authentication for all project management routes
router.use(authenticate);
router.use(
  "/:projectId/analytics",
  validateProjectAccess,
  projectAnalyticsRoutes,
);
router.post(
  "/:projectId/requests/:requestId/explain",
  validateProjectAccess,
  errorExplainerController.explainRequest,
);
// Top-level Project Management Endpoints
router.post("/", projectController.createProject);
router.get("/", projectController.listProjects);
router.get("/:projectId", validateProjectAccess, projectController.getProject);
router.patch(
  "/:projectId",
  validateProjectAccess,
  projectController.updateProject,
);
router.delete(
  "/:projectId",
  validateProjectAccess,
  projectController.deleteProject,
);

// Nested API Key Management Endpoints -> /api/projects/:projectId/api-keys
router.use("/:projectId/api-keys", validateProjectAccess, apiKeyRoutes);

// Nested Route Management Endpoints -> /api/projects/:projectId/routes
router.use("/:projectId/routes", validateProjectAccess, routeRoutes);

// Nested API Documentation Endpoints -> /api/projects/:projectId/documentation
router.use(
  "/:projectId/documentation",
  validateProjectAccess,
  documentationRoutes,
);

export default router;
