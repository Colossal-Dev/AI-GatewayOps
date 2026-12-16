import RequestLog from "../models/request-log.model.js";

let customLoggerHook = null;

export function setLogHook(hook) {
  customLoggerHook = hook;
}

export function resetLogHook() {
  customLoggerHook = null;
}

function getProjectId(req) {
  if (req.project?._id) {
    return req.project._id.toString();
  }

  if (req.project?.id) {
    return req.project.id.toString();
  }

  return null;
}

function getApiKeyId(req) {
  return (
    req.apiKey?.keyId || req.apiKey?._id?.toString() || req.apiKey?.id || null
  );
}

function getSafePath(req) {
  const originalUrl = req.originalUrl || req.url || "/";

  try {
    return new URL(originalUrl, "http://gateway.local").pathname;
  } catch {
    return "/";
  }
}

export function extractLogData(req, res, durationMs) {
  const requestId =
    req.requestId || res.getHeader?.("X-Request-ID") || "unknown";

  const routeId = req.routeConfig?._id ? req.routeConfig._id.toString() : null;

  return {
    requestId,
    projectId: getProjectId(req),
    apiKeyId: getApiKeyId(req),
    routeId,

    // Keep both fields for compatibility
    method: req.method.toUpperCase(),
    url: getSafePath(req),
    path: getSafePath(req),

    // Route pattern, e.g. /users/:id
    route: req.routeConfig?.path || null,

    statusCode: res.statusCode || 200,
    errorCode: req.gatewayError?.code || null,
    errorMessage: req.gatewayError?.message || null,
    durationMs: Number(durationMs.toFixed(2)),
    cacheStatus: res.getHeader?.("X-Gateway-Cache") || "UNKNOWN",
  };
}

export function formatLogMessage(logData) {
  return [
    "[Gateway Access]",
    `${logData.method} ${logData.path}`,
    `${logData.statusCode}`,
    `${logData.durationMs}ms`,
    `[reqId: ${logData.requestId}]`,
    logData.projectId ? `[projectId: ${logData.projectId}]` : "",
    logData.apiKeyId ? `[apiKeyId: ${logData.apiKeyId}]` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

async function persistRequestLog(logData) {
  // Do not store health checks or requests without a project.
  if (!logData.projectId) {
    return;
  }

  // Do not queue writes while MongoDB is disconnected.
  if (RequestLog.db.readyState !== 1) {
    return;
  }

  try {
    await RequestLog.create(logData);
  } catch (error) {
    console.error(
      `[requestLogger] MongoDB analytics write failed: ${error.message}`,
    );
  }
}

function requestLogger(req, res, next) {
  const startTime = process.hrtime.bigint();
  let logged = false;

  const logCompletion = () => {
    if (logged) return;
    logged = true;

    try {
      const elapsedNs = process.hrtime.bigint() - startTime;
      const durationMs = Number(elapsedNs) / 1e6;

      const logData = extractLogData(req, res, durationMs);

      req.logData = logData;

      const logMsg = formatLogMessage(logData);
      console.log(logMsg);

      if (typeof customLoggerHook === "function") {
        customLoggerHook(logData, logMsg);
      }

      // Fire-and-forget: analytics must not delay the API response.
      void persistRequestLog(logData);
    } catch (error) {
      console.error(
        `[requestLogger] Error logging request completion: ${error.message}`,
      );
    }
  };

  res.once("finish", logCompletion);
  res.once("close", logCompletion);

  return next();
}

export { requestLogger };
export default requestLogger;
