import { getRedisClient } from "../config/redis.js";

const DEFAULT_WINDOW_SECONDS = 60;
const DEFAULT_MAX_REQUESTS = 60;

/**
 * Atomically increments the request counter and sets its TTL.
 *
 * Redis executes this Lua script as one atomic operation.
 */
const RATE_LIMIT_SCRIPT = `
  local count = redis.call('INCR', KEYS[1])

  if count == 1 then
    redis.call('EXPIRE', KEYS[1], ARGV[1])
  end

  return count
`;

export function getRateLimitConfig() {
  const envWindow = parseInt(process.env.RATE_LIMIT_WINDOW_SECONDS || "", 10);

  const envMax = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || "", 10);

  const windowSeconds =
    Number.isInteger(envWindow) && envWindow > 0
      ? envWindow
      : DEFAULT_WINDOW_SECONDS;

  const maxRequests =
    Number.isInteger(envMax) && envMax > 0 ? envMax : DEFAULT_MAX_REQUESTS;

  return { windowSeconds, maxRequests };
}

export function getRateLimitRedisKey(apiKeyId, windowIndex) {
  return `gateway:ratelimit:${apiKeyId}:${windowIndex}`;
}

async function rateLimiter(req, res, next) {
  const apiKeyId =
    req.apiKey?.keyId || req.apiKey?._id?.toString() || req.apiKey?.id;

  // Skip rate limiting if no authenticated API key exists.
  if (!apiKeyId) {
    return next();
  }

  const { windowSeconds, maxRequests } = getRateLimitConfig();

  const nowSeconds = Math.floor(Date.now() / 1000);
  const currentWindow = Math.floor(nowSeconds / windowSeconds);

  const redisKey = getRateLimitRedisKey(apiKeyId, currentWindow);

  let redisClient = null;

  try {
    redisClient = getRedisClient();
  } catch (err) {
    console.error(
      `[RateLimiter] Error retrieving Redis client: ${err.message}`,
    );
  }

  // Fail open if Redis is unavailable.
  if (!redisClient || !redisClient.isOpen) {
    console.warn(
      "[RateLimiter] Redis is unavailable. Allowing request to proceed.",
    );

    return next();
  }

  try {
    // Atomic INCR + EXPIRE operation.
    const count = Number(
      await redisClient.eval(RATE_LIMIT_SCRIPT, {
        keys: [redisKey],
        arguments: [String(windowSeconds)],
      }),
    );

    if (!Number.isSafeInteger(count) || count < 1) {
      throw new Error("Invalid rate limit counter returned by Redis");
    }

    const remaining = Math.max(0, maxRequests - count);

    const resetSeconds = Math.max(
      1,
      (currentWindow + 1) * windowSeconds - nowSeconds,
    );

    res.setHeader("X-RateLimit-Limit", maxRequests.toString());

    res.setHeader("X-RateLimit-Remaining", remaining.toString());

    if (count > maxRequests) {
      res.setHeader("Retry-After", resetSeconds.toString());

      return res.status(429).json({
        success: false,
        error: {
          code: "RATE_LIMIT_EXCEEDED",
          message: "Rate limit exceeded. Please try again later.",
        },
      });
    }

    return next();
  } catch (error) {
    console.error(
      `[RateLimiter] Redis rate limiting operation failed: ${error.message}`,
    );

    // Fail open if Redis operation fails.
    return next();
  }
}

export { rateLimiter };
export default rateLimiter;
