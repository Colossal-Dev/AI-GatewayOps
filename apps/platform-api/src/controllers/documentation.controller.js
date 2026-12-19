import {
  generateProjectDocumentation,
  getProjectDocumentation,
} from "../services/documentation.service.js";

// POST /api/projects/:projectId/documentation/generate
async function generateDocumentation(req, res, next) {
  try {
    const force = req.query.force === "true";

    const result = await generateProjectDocumentation(req.params.projectId, {
      force,
    });

    return res.status(200).json({
      success: true,
      message: result.cached
        ? "Existing API documentation returned successfully"
        : "API documentation generated successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

// GET /api/projects/:projectId/documentation
// This endpoint only retrieves saved documentation.
async function getDocumentation(req, res, next) {
  try {
    const result = await getProjectDocumentation(req.params.projectId);

    return res.status(200).json({
      success: true,
      message: "API documentation retrieved successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export { generateDocumentation, getDocumentation };
