import { Router } from "express";

import {
  generateDocumentation,
  getDocumentation,
} from "../controllers/documentation.controller.js";

const router = Router({ mergeParams: true });

// Generate or regenerate API documentation.
router.post("/generate", generateDocumentation);

// Retrieve saved documentation without calling AI.
router.get("/", getDocumentation);

export default router;
