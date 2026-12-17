import crypto from "node:crypto";

import RequestLog from "../../../gateway/src/models/request-log.model.js";
import ErrorExplanation from "../models/ErrorExplanation.js";
import env from "../config/env.js";
import { getAIProvider } from "./ai/ai-provider.factory.js";
import ApiError from "../utils/ApiError.js";

const CACHE_TTL_DAYS = 7;

function normalizePath(path) {
  if (typeof path !== "string") {
    return "/";
  }

  return path
    .split("/")
    .map((segment) => {
      // Mask common IDs and potentially sensitive path parameters.
      if (
        /^[0-9]+$/.test(segment) ||
        /^[a-f0-9]{24}$/i.test(segment) ||
        /^[0-9a-f]{8}-[0-9a-f-]{27,}$/i.test(segment) ||
        segment.length > 40
      ) {
        return ":param";
      }

      return segment;
    })
    .join("/")
    .slice(0, 500);
}

function buildErrorContext(requestLog) {
  return {
    method: requestLog.method,
    path: normalizePath(requestLog.path),
    statusCode: requestLog.statusCode,
    cacheStatus: requestLog.cacheStatus || "UNKNOWN",
    errorCode: requestLog.errorCode || `HTTP_${requestLog.statusCode}`,
  };
}

function createCacheKey(projectId, provider, model, errorContext) {
  const fingerprint = JSON.stringify({
    projectId: projectId.toString(),
    provider,
    model,
    errorContext,
  });

  return crypto.createHash("sha256").update(fingerprint).digest("hex");
}

async function explainRequestError({ projectId, requestId }) {
  if (!projectId || !requestId || typeof requestId !== "string") {
    throw new Error("Project ID and request ID are required");
  }

  if (requestId.length > 200) {
    throw new Error("Invalid request ID");
  }

  // Find the request only within the specified project.
  const requestLog = await RequestLog.findOne({
    requestId,
    projectId,
  }).lean();

  if (!requestLog) {
    const error = new Error("Request log not found");
    error.code = "REQUEST_LOG_NOT_FOUND";
    throw error;
  }

  // Only failed requests can be explained.
  if (requestLog.statusCode < 400) {
    const error = new Error("Only failed requests can be explained");
    error.code = "REQUEST_NOT_FAILED";
    throw error;
  }

  // Do not send raw error messages or sensitive request data to Gemini.
  const errorContext = buildErrorContext(requestLog);

  const providerName = env.AI_PROVIDER.toLowerCase();
  const modelName = env.GEMINI_MODEL;

  const cacheKey = createCacheKey(
    projectId,
    providerName,
    modelName,
    errorContext,
  );

  // Return a cached explanation if it has not expired.
  const cachedExplanation = await ErrorExplanation.findOne({
    cacheKey,
    expiresAt: { $gt: new Date() },
  }).lean();

  if (cachedExplanation) {
    return {
      explanation: cachedExplanation.explanation,
      cached: true,
    };
  }

  // Call the configured AI provider only on a cache miss.
  let explanation;

  try {
    const aiProvider = getAIProvider();
    explanation = await aiProvider.explainError(errorContext);
  } catch (error) {
    // Keep provider details in server logs, never expose them to clients.
    console.error("[AI Error Explainer] Provider failure:", error.message);

    throw new ApiError(
      502,
      "AI_PROVIDER_ERROR",
      "The AI provider could not generate an explanation. Please try again later.",
    );
  }

  const expiresAt = new Date(Date.now() + CACHE_TTL_DAYS * 24 * 60 * 60 * 1000);

  const cacheEntry = new ErrorExplanation({
    cacheKey,
    projectId,
    provider: providerName,
    model: modelName,
    errorCode: errorContext.errorCode,
    explanation,
    expiresAt,
  });

  try {
    await cacheEntry.save();
  } catch (error) {
    // Another simultaneous request may have saved the same cache entry.
    if (error.code === 11000) {
      const existingEntry = await ErrorExplanation.findOne({
        cacheKey,
        expiresAt: { $gt: new Date() },
      }).lean();

      if (existingEntry) {
        return {
          explanation: existingEntry.explanation,
          cached: true,
        };
      }
    }

    throw error;
  }

  return {
    explanation,
    cached: false,
  };
}

export { explainRequestError };

export default {
  explainRequestError,
};
