import * as routeService from "../services/route.service.js";

/**
 * Creates a new route in a project.
 * POST /api/projects/:projectId/routes
 */
export async function createRoute(req, res, next) {
  try {
    const { projectId } = req.params;

    const { path, method, upstreamUrl, cache } = req.body || {};

    const route = await routeService.createRoute({
      projectId,
      path,
      method,
      upstreamUrl,
      cache,
    });

    return res.status(201).json({
      success: true,
      data: {
        route,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Lists all routes for a project.
 * GET /api/projects/:projectId/routes
 */
export async function listRoutes(req, res, next) {
  try {
    const { projectId } = req.params;

    const routes = await routeService.listRoutes(projectId);

    return res.status(200).json({
      success: true,
      data: {
        routes,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Gets a specific route.
 * GET /api/projects/:projectId/routes/:routeId
 */
export async function getRoute(req, res, next) {
  try {
    const { projectId, routeId } = req.params;

    const route = await routeService.getRouteById({
      projectId,
      routeId,
    });

    return res.status(200).json({
      success: true,
      data: {
        route,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Updates a route.
 * PATCH /api/projects/:projectId/routes/:routeId
 */
export async function updateRoute(req, res, next) {
  try {
    const { projectId, routeId } = req.params;

    const updatedRoute = await routeService.updateRoute({
      projectId,
      routeId,
      updates: req.body,
    });

    return res.status(200).json({
      success: true,
      data: {
        route: updatedRoute,
      },
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * Deletes a route.
 * DELETE /api/projects/:projectId/routes/:routeId
 */
export async function deleteRoute(req, res, next) {
  try {
    const { projectId, routeId } = req.params;

    const result = await routeService.deleteRoute({
      projectId,
      routeId,
    });

    return res.status(200).json({
      success: true,
      message: result.message,
    });
  } catch (error) {
    return next(error);
  }
}
