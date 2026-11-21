import {
  jest,
  describe,
  test,
  expect,
  beforeAll,
  afterAll,
  beforeEach,
} from "@jest/globals";

import { createClient } from "redis";

import rateLimiter, {
  getRateLimitRedisKey,
} from "../apps/gateway/src/middleware/rateLimiter.js";

import { setRedisClient } from "../apps/gateway/src/config/redis.js";

describe("Rate Limiter - Real Redis Integration", () => {
  let redisClient;
  let redisKey;

  const apiKeyId = `integration-test-${process.pid}`;

  function createRequest() {
    return {
      apiKey: {
        keyId: apiKeyId,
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

  beforeAll(async () => {
    process.env.RATE_LIMIT_WINDOW_SECONDS = "60";
    process.env.RATE_LIMIT_MAX_REQUESTS = "2";

    redisClient = createClient({
      url: process.env.REDIS_URL || "redis://127.0.0.1:6379",
    });

    redisClient.on("error", (error) => {
      console.error("[Redis Integration Test]", error.message);
    });

    await redisClient.connect();

    setRedisClient(redisClient);

    const nowSeconds = Math.floor(Date.now() / 1000);
    const currentWindow = Math.floor(nowSeconds / 60);

    redisKey = getRateLimitRedisKey(apiKeyId, currentWindow);

    await redisClient.del(redisKey);
  });

  afterAll(async () => {
    if (redisClient?.isOpen) {
      await redisClient.del(redisKey);
    }

    setRedisClient(null);

    if (redisClient?.isOpen) {
      await redisClient.quit();
    }

    delete process.env.RATE_LIMIT_WINDOW_SECONDS;
    delete process.env.RATE_LIMIT_MAX_REQUESTS;
  });

  beforeEach(async () => {
    await redisClient.del(redisKey);
  });

  test("should increment the counter in actual Redis", async () => {
    const next = createNext();
    const res = createResponse();

    await rateLimiter(createRequest(), res, next);

    const count = await redisClient.get(redisKey);

    expect(count).toBe("1");
    expect(next).toHaveBeenCalledTimes(1);
    expect(res.headers["X-RateLimit-Remaining"]).toBe("1");
  });

  test("should block requests after reaching the limit", async () => {
    const firstResponse = createResponse();
    const secondResponse = createResponse();
    const thirdResponse = createResponse();

    const firstNext = createNext();
    const secondNext = createNext();
    const thirdNext = createNext();

    await rateLimiter(createRequest(), firstResponse, firstNext);
    await rateLimiter(createRequest(), secondResponse, secondNext);
    await rateLimiter(createRequest(), thirdResponse, thirdNext);

    expect(firstNext).toHaveBeenCalledTimes(1);
    expect(secondNext).toHaveBeenCalledTimes(1);

    expect(thirdResponse.statusCode).toBe(429);
    expect(thirdResponse.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    expect(thirdNext).not.toHaveBeenCalled();

    const count = await redisClient.get(redisKey);
    expect(count).toBe("3");
  });

  test("should set an expiry on the Redis counter", async () => {
    const next = createNext();
    const res = createResponse();

    await rateLimiter(createRequest(), res, next);

    const ttl = await redisClient.ttl(redisKey);

    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });
});
