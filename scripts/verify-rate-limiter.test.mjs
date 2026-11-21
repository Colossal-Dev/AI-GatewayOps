import {
  jest,
  describe,
  test,
  expect,
  beforeEach,
  afterEach,
} from "@jest/globals";

import { rateLimiter } from "../apps/gateway/src/middleware/rateLimiter.js";
import { setRedisClient } from "../apps/gateway/src/config/redis.js";

describe("Rate Limiter Middleware", () => {
  let redisStore;
  let redisClient;

  function createRequest(keyId = "test-key-1") {
    return {
      apiKey: {
        keyId,
        _id: `mongo-${keyId}`,
      },
    };
  }

  function createResponse() {
    const headers = {};

    return {
      headers,
      statusCode: 200,
      body: null,

      setHeader(name, value) {
        headers[name] = value;
        return this;
      },

      status(code) {
        this.statusCode = code;
        return this;
      },

      json(data) {
        this.body = data;
        return this;
      },
    };
  }

  function createNext() {
    return jest.fn();
  }

  beforeEach(() => {
    process.env.RATE_LIMIT_WINDOW_SECONDS = "60";
    process.env.RATE_LIMIT_MAX_REQUESTS = "60";

    redisStore = new Map();

    redisClient = {
      isOpen: true,

      async eval(script, options) {
        const key = options.keys[0];
        const count = (redisStore.get(key) || 0) + 1;

        redisStore.set(key, count);

        return count;
      },
    };

    setRedisClient(redisClient);

    // Use a predictable time inside the first 60-second window.
    jest.spyOn(Date, "now").mockReturnValue(120000);
  });

  afterEach(() => {
    setRedisClient(null);

    delete process.env.RATE_LIMIT_WINDOW_SECONDS;
    delete process.env.RATE_LIMIT_MAX_REQUESTS;

    jest.restoreAllMocks();
  });

  test("should allow the first request and set correct headers", async () => {
    const req = createRequest();
    const res = createResponse();
    const next = createNext();

    await rateLimiter(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.headers["X-RateLimit-Limit"]).toBe("60");
    expect(res.headers["X-RateLimit-Remaining"]).toBe("59");
  });

  test("should allow requests up to the configured limit", async () => {
    for (let i = 0; i < 60; i++) {
      const req = createRequest();
      const res = createResponse();
      const next = createNext();

      await rateLimiter(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.statusCode).toBe(200);
    }
  });

  test("should reject the 61st request with HTTP 429", async () => {
    for (let i = 0; i < 60; i++) {
      await rateLimiter(createRequest(), createResponse(), createNext());
    }

    const res = createResponse();
    const next = createNext();

    await rateLimiter(createRequest(), res, next);

    expect(res.statusCode).toBe(429);
    expect(res.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(next).not.toHaveBeenCalled();
    expect(res.headers["Retry-After"]).toBeDefined();
    expect(res.headers["X-RateLimit-Remaining"]).toBe("0");
  });

  test("should maintain separate limits for different API keys", async () => {
    for (let i = 0; i < 60; i++) {
      await rateLimiter(createRequest("key-A"), createResponse(), createNext());
    }

    const res = createResponse();
    const next = createNext();

    await rateLimiter(createRequest("key-B"), res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
    expect(res.headers["X-RateLimit-Remaining"]).toBe("59");
  });

  test("should reset the counter when a new window starts", async () => {
    for (let i = 0; i < 60; i++) {
      await rateLimiter(createRequest(), createResponse(), createNext());
    }

    // Move to the next 60-second window.
    Date.now.mockReturnValue(180000);

    const res = createResponse();
    const next = createNext();

    await rateLimiter(createRequest(), res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
    expect(res.headers["X-RateLimit-Remaining"]).toBe("59");
  });

  test("should allow requests when Redis is unavailable", async () => {
    setRedisClient(null);

    const next = createNext();
    const res = createResponse();

    await rateLimiter(createRequest(), res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
  });

  test("should allow requests when Redis operation fails", async () => {
    const failingRedis = {
      isOpen: true,

      async eval() {
        throw new Error("Redis operation failed");
      },
    };

    setRedisClient(failingRedis);

    const next = createNext();
    const res = createResponse();

    await rateLimiter(createRequest(), res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
  });

  test("should skip rate limiting when API key is missing", async () => {
    const req = { apiKey: null };
    const res = createResponse();
    const next = createNext();

    await rateLimiter(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
  });
});
