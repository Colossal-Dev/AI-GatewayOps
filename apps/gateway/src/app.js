import express from "express";
import healthRoutes from "./routes/health.routes.js";
import requestId from "./middleware/requestId.js";
import requestLogger from "./middleware/requestLogger.js";
import apiKeyAuth from "./middleware/apiKeyAuth.js";
import rateLimiter from "./middleware/rateLimiter.js";
import routeMatcher from "./middleware/routeMatcher.js";
import upstreamProxy from "./middleware/upstreamProxy.js";
import errorHandler from "./middleware/errorHandler.js";

export function createApp({ upstreamProxyMiddleware = upstreamProxy } = {}) {
  const app = express();

  // Correlation ID & Request Observability Logging
  app.use(requestId);
  app.use(requestLogger);

  // Body parsing (1 MiB maximum request body)
  app.use(express.json({ limit: "1mb" }));
  app.use(
    express.urlencoded({
      extended: true,
      limit: "1mb",
    }),
  );

  // Public health check routes
  app.use("/api/health", healthRoutes);
  app.use("/health", healthRoutes);

  // Gateway Proxy Middleware Pipeline
  // Strict execution order:
  // apiKeyAuth -> rateLimiter -> routeMatcher -> upstreamProxy
  const proxyMiddleware = [
    apiKeyAuth,
    rateLimiter,
    routeMatcher,
    upstreamProxyMiddleware,
  ];

  app.use("/proxy", proxyMiddleware);
  app.use(proxyMiddleware);

  // Centralized error handler (must remain last)
  app.use(errorHandler);

  return app;
}

// Production app: always uses the secure upstream proxy.
const app = createApp();

export default app;
