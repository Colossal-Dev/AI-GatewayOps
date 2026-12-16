export default function errorHandler(err, req, res, next) {
  const isDnsTimeout = err.message === "Upstream hostname resolution timed out";

  const isDnsResolutionError = [
    "Unable to resolve upstream hostname",
    "Hostname did not resolve to any IP address",
  ].includes(err.message);

  const isUpstreamTimeout =
    isDnsTimeout ||
    err.name === "TimeoutError" ||
    err.cause?.name === "TimeoutError" ||
    err.code === "UND_ERR_HEADERS_TIMEOUT" ||
    err.code === "UND_ERR_BODY_TIMEOUT" ||
    err.cause?.code === "UND_ERR_HEADERS_TIMEOUT" ||
    err.cause?.code === "UND_ERR_BODY_TIMEOUT";

  const isUpstreamNetworkError =
    isDnsResolutionError ||
    err.name === "FetchError" ||
    err.code === "ECONNREFUSED" ||
    err.code === "ENOTFOUND" ||
    err.cause?.code === "ECONNREFUSED" ||
    err.cause?.code === "ENOTFOUND" ||
    (err instanceof TypeError && err.message === "fetch failed");

  const statusCode = Number.isInteger(err.statusCode || err.status)
    ? err.statusCode || err.status
    : isUpstreamTimeout
      ? 504
      : isUpstreamNetworkError
        ? 502
        : 500;

  const errorCode = isUpstreamTimeout
    ? "UPSTREAM_TIMEOUT"
    : err.message === "Hostname resolves to a prohibited IP address" ||
        err.message === "Upstream IP address is not allowed"
      ? "UPSTREAM_IP_NOT_ALLOWED"
      : isDnsResolutionError
        ? "UPSTREAM_DNS_ERROR"
        : err.code && typeof err.code === "string" && isNaN(Number(err.code))
          ? err.code
          : statusCode === 502
            ? "BAD_GATEWAY"
            : "INTERNAL_SERVER_ERROR";

  // Create a safe, user-facing error message.
  const errorMessage = isUpstreamTimeout
    ? "Upstream service timed out"
    : isDnsResolutionError
      ? "Unable to resolve upstream hostname"
      : errorCode === "UPSTREAM_IP_NOT_ALLOWED"
        ? "Upstream IP address is not allowed"
        : isUpstreamNetworkError
          ? "Upstream service is unreachable or unavailable"
          : statusCode >= 500
            ? "An unexpected error occurred"
            : err.message || "An unexpected error occurred";

  // Attach safe error metadata for the request logger.
  // Do not attach raw exception messages or stack traces.
  req.gatewayError = {
    code: errorCode,
    message: errorMessage,
  };

  console.error(
    `[Gateway Error] [${req.method} ${req.originalUrl || req.url}]: ${
      err.stack || err.message
    }`,
  );

  return res.status(statusCode).json({
    success: false,
    error: {
      code: errorCode,
      message: errorMessage,
    },
  });
}
