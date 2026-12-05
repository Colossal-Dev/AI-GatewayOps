import mongoose from "mongoose";
import Route from "../models/Route.js";
import ApiError from "../utils/ApiError.js";

const ALLOWED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/**
 * Validates a route path pattern.
 * Must be a non-empty string starting with '/'.
 */
export function validateRoutePath(path) {
  if (typeof path !== "string") return false;

  const trimmed = path.trim();

  return trimmed.length > 0 && trimmed.startsWith("/");
}

/**
 * Validates an HTTP method string.
 */
export function validateRouteMethod(method) {
  if (typeof method !== "string") return false;

  return ALLOWED_METHODS.includes(method.trim().toUpperCase());
}

/**
 * Validates an upstream URL.
 * Only HTTP and HTTPS URLs are accepted.
 */
export function validateUpstreamUrl(upstreamUrl) {
  if (typeof upstreamUrl !== "string" || !upstreamUrl.trim()) {
    return false;
  }

  try {
    const parsedUrl = new URL(upstreamUrl.trim());

    return (
      ["http:", "https:"].includes(parsedUrl.protocol) &&
      !parsedUrl.username &&
      !parsedUrl.password
    );
  } catch {
    return false;
  }
}

/**
 * Validates cache configuration.
 */
function validateCacheConfig(cache = {}) {
  if (!cache || typeof cache !== "object" || Array.isArray(cache)) {
    throw new ApiError(400, "VALIDATION_ERROR", "cache must be an object");
  }

  const enabled = cache.enabled ?? false;
  const ttlSeconds = cache.ttlSeconds ?? 300;

  if (typeof enabled !== "boolean") {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "cache.enabled must be a boolean",
    );
  }

  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 1) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "cache.ttlSeconds must be a positive integer",
    );
  }

  return { enabled, ttlSeconds };
}

/**
 * Creates a new route for a project.
 *
 * @param {Object} params
 * @param {string} params.projectId
 * @param {string} params.path
 * @param {string} params.method
 * @param {string} params.upstreamUrl
 * @param {Object} params.cache
 */
export async function createRoute({
  projectId,
  path,
  method,
  upstreamUrl,
  cache = {},
}) {
  if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid project ID format");
  }

  if (!validateRoutePath(path)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      'Route path is required and must be a non-empty string starting with "/" (e.g. /users or /users/:id)',
    );
  }

  if (!validateRouteMethod(method)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `HTTP method is invalid. Allowed methods: ${ALLOWED_METHODS.join(", ")}`,
    );
  }

  if (!validateUpstreamUrl(upstreamUrl)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "A valid HTTP or HTTPS upstream URL is required",
    );
  }

  const { enabled, ttlSeconds } = validateCacheConfig(cache);

  const normalizedPath = path.trim();
  const normalizedMethod = method.trim().toUpperCase();

  // Check for duplicate route definition in this project.
  const existingRoute = await Route.findOne({
    projectId,
    method: normalizedMethod,
    path: normalizedPath,
  });

  if (existingRoute) {
    throw new ApiError(
      409,
      "ROUTE_ALREADY_EXISTS",
      `A route with method "${normalizedMethod}" and path "${normalizedPath}" already exists for this project`,
    );
  }

  const route = await Route.create({
    projectId,
    path: normalizedPath,
    method: normalizedMethod,
    upstreamUrl: upstreamUrl.trim(),
    cache: {
      enabled,
      ttlSeconds,
    },
  });

  return route;
}

/**
 * Lists all configured routes for a project.
 */
export async function listRoutes(projectId) {
  if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid project ID format");
  }

  return await Route.find({ projectId }).sort({ createdAt: -1 });
}

/**
 * Retrieves a single route by ID for a project.
 */
export async function getRouteById({ projectId, routeId }) {
  if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid project ID format");
  }

  if (!routeId || !mongoose.Types.ObjectId.isValid(routeId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid route ID format");
  }

  const route = await Route.findOne({
    _id: routeId,
    projectId,
  });

  if (!route) {
    throw new ApiError(404, "ROUTE_NOT_FOUND", "Route not found");
  }

  return route;
}

/**
 * Updates a route definition.
 *
 * Supported updates:
 * path, method, upstreamUrl, cache.enabled, cache.ttlSeconds
 */
export async function updateRoute({ projectId, routeId, updates = {} }) {
  if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid project ID format");
  }

  if (!routeId || !mongoose.Types.ObjectId.isValid(routeId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid route ID format");
  }

  if (!updates || typeof updates !== "object" || Array.isArray(updates)) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Route updates must be an object",
    );
  }

  const route = await Route.findOne({
    _id: routeId,
    projectId,
  });

  if (!route) {
    throw new ApiError(404, "ROUTE_NOT_FOUND", "Route not found");
  }

  let newPath = route.path;
  let newMethod = route.method;

  // Validate and update path.
  if (updates.path !== undefined) {
    if (!validateRoutePath(updates.path)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        'Route path must be a non-empty string starting with "/"',
      );
    }

    newPath = updates.path.trim();
  }

  // Validate and update method.
  if (updates.method !== undefined) {
    if (!validateRouteMethod(updates.method)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        `HTTP method is invalid. Allowed methods: ${ALLOWED_METHODS.join(", ")}`,
      );
    }

    newMethod = updates.method.trim().toUpperCase();
  }

  // Validate and update upstream URL.
  if (updates.upstreamUrl !== undefined) {
    if (!validateUpstreamUrl(updates.upstreamUrl)) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "A valid HTTP or HTTPS upstream URL is required",
      );
    }

    route.upstreamUrl = updates.upstreamUrl.trim();
  }

  // Validate and update cache configuration.
  if (updates.cache !== undefined) {
    if (
      !updates.cache ||
      typeof updates.cache !== "object" ||
      Array.isArray(updates.cache)
    ) {
      throw new ApiError(400, "VALIDATION_ERROR", "cache must be an object");
    }

    if (updates.cache.enabled !== undefined) {
      if (typeof updates.cache.enabled !== "boolean") {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "cache.enabled must be a boolean",
        );
      }

      route.cache.enabled = updates.cache.enabled;
    }

    if (updates.cache.ttlSeconds !== undefined) {
      if (
        !Number.isInteger(updates.cache.ttlSeconds) ||
        updates.cache.ttlSeconds < 1
      ) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "cache.ttlSeconds must be a positive integer",
        );
      }

      route.cache.ttlSeconds = updates.cache.ttlSeconds;
    }
  }

  // Check duplicate conflict if path or method is changing.
  if (newPath !== route.path || newMethod !== route.method) {
    const duplicate = await Route.findOne({
      projectId,
      method: newMethod,
      path: newPath,
      _id: { $ne: route._id },
    });

    if (duplicate) {
      throw new ApiError(
        409,
        "ROUTE_ALREADY_EXISTS",
        `A route with method "${newMethod}" and path "${newPath}" already exists for this project`,
      );
    }
  }

  route.path = newPath;
  route.method = newMethod;

  await route.save();

  return route;
}

/**
 * Deletes a route definition.
 */
export async function deleteRoute({ projectId, routeId }) {
  if (!projectId || !mongoose.Types.ObjectId.isValid(projectId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid project ID format");
  }

  if (!routeId || !mongoose.Types.ObjectId.isValid(routeId)) {
    throw new ApiError(400, "INVALID_ID", "Invalid route ID format");
  }

  const deletedRoute = await Route.findOneAndDelete({
    _id: routeId,
    projectId,
  });

  if (!deletedRoute) {
    throw new ApiError(404, "ROUTE_NOT_FOUND", "Route not found");
  }

  return { message: "Route successfully deleted" };
}
