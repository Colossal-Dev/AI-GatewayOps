import http from "node:http";
import assert from "node:assert/strict";

import { createUpstreamProxy } from "../apps/gateway/src/middleware/upstreamProxy.js";

/**
 * TEST-ONLY FETCHER
 *
 * Uses Node's native fetch to reach our local mock server.
 * This is intentionally limited to this verification script.
 * Production continues to use secureFetch().
 */
async function testFetcher(url, options = {}) {
  const response = await globalThis.fetch(url, {
    ...options,
    redirect: "manual",
  });

  return {
    response,
    close: async () => {},
  };
}

// Create a separate middleware instance for testing.
const upstreamProxy = createUpstreamProxy({
  fetcher: testFetcher,
});

/**
 * Express response mock.
 */
function createMockRes() {
  const headers = {};

  const res = {
    statusCode: 200,
    headers,
    body: null,

    status(code) {
      this.statusCode = code;
      return this;
    },

    set(nameOrHeaders, value) {
      if (typeof nameOrHeaders === "string") {
        this.headers[nameOrHeaders.toLowerCase()] = value;
      } else if (nameOrHeaders && typeof nameOrHeaders === "object") {
        for (const [name, headerValue] of Object.entries(nameOrHeaders)) {
          this.headers[name.toLowerCase()] = headerValue;
        }
      }

      return this;
    },

    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },

    getHeader(name) {
      return this.headers[name.toLowerCase()];
    },

    send(data) {
      this.body = data;
      return this;
    },

    end(data) {
      this.body = data ?? Buffer.alloc(0);
      return this;
    },

    json(data) {
      this.body = JSON.stringify(data);
      this.headers["content-type"] = "application/json";
      return this;
    },
  };

  return res;
}

/**
 * Create a request matching the actual Gateway structure.
 */
function createMockReq({
  method = "GET",
  url = "/",
  headers = {},
  body = undefined,
  upstreamUrl,
  cache = {},
} = {}) {
  const normalizedHeaders = {};

  for (const [key, value] of Object.entries(headers)) {
    normalizedHeaders[key.toLowerCase()] = value;
  }

  return {
    project: {
      _id: "test-project-id",
    },

    routeConfig: {
      _id: "test-route-id",
      upstreamUrl,
      cache,
    },

    method,
    path: url.split("?")[0],
    url,
    originalUrl: url,
    headers: normalizedHeaders,
    body,
    requestId: "test-request-id",
  };
}

/**
 * Start a local mock upstream server.
 */
function startMockUpstreamServer() {
  let lastReceivedRequest = null;
  let customResponseConfig = null;

  const server = http.createServer((req, res) => {
    let rawBody = "";

    req.on("data", (chunk) => {
      rawBody += chunk;
    });

    req.on("end", () => {
      lastReceivedRequest = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: rawBody,
      };

      if (customResponseConfig) {
        res.writeHead(
          customResponseConfig.status || 200,
          customResponseConfig.headers || {
            "Content-Type": "application/json",
          },
        );

        res.end(customResponseConfig.body || "");
      } else {
        res.writeHead(200, {
          "Content-Type": "application/json",
          "X-Custom-Upstream": "active",
        });

        res.end(
          JSON.stringify({
            status: "upstream_ok",
            receivedUrl: req.url,
          }),
        );
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);

    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;

      const baseUrl = `http://127.0.0.1:${port}`;

      resolve({
        server,
        baseUrl,

        getLastRequest: () => lastReceivedRequest,

        setResponse: (config) => {
          customResponseConfig = config;
        },

        close: () =>
          new Promise((resolveClose, rejectClose) => {
            server.close((err) => {
              if (err) rejectClose(err);
              else resolveClose();
            });
          }),
      });
    });
  });
}

/**
 * Execute middleware and capture next(error).
 */
async function executeMiddleware(proxy, req, res) {
  let nextError = null;

  await proxy(req, res, (err) => {
    nextError = err || null;
  });

  return nextError;
}

async function runTests() {
  console.log("=== upstreamProxy Middleware Verification Suite ===\n");

  const upstream = await startMockUpstreamServer();

  try {
    // ---------------------------------------------
    // TEST 1: Base path and proxy prefix handling
    // ---------------------------------------------
    {
      console.log("[Test 1] Base path and proxy prefix handling");

      const req = createMockReq({
        upstreamUrl: `${upstream.baseUrl}/v1/`,
        url: "/proxy/users/123?page=2&limit=10",
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);

      const lastReq = upstream.getLastRequest();

      assert.equal(lastReq.url, "/v1/users/123?page=2&limit=10");

      console.log(
        "  -> PASS: Base path, proxy prefix, and query handled correctly\n",
      );
    }

    // ---------------------------------------------
    // TEST 2: Successful GET forwarding
    // ---------------------------------------------
    {
      console.log("[Test 2] Successful GET request forwarding");

      upstream.setResponse({
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Upstream-Header": "gateway-test",

          // These headers are connection-specific and must not
          // be forwarded to the gateway client.
          Connection: "X-Internal-Response, X-Debug-Response",
          "X-Internal-Response": "internal-secret",
          "X-Debug-Response": "debug-enabled",
        },
        body: JSON.stringify({
          message: "hello from upstream",
        }),
      });

      const req = createMockReq({
        upstreamUrl: upstream.baseUrl,
        url: "/api/v1/products",
        headers: {
          Accept: "application/json",
          "X-Custom-Client": "client-val",
        },
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);

      const lastReq = upstream.getLastRequest();

      assert.equal(lastReq.method, "GET");
      assert.equal(lastReq.url, "/api/v1/products");

      assert.equal(lastReq.headers["x-custom-client"], "client-val");

      assert.equal(res.statusCode, 200);

      assert.equal(res.getHeader("x-upstream-header"), "gateway-test");
      assert.equal(
        res.getHeader("connection"),
        undefined,
        "Connection header must not reach the client",
      );

      assert.equal(
        res.getHeader("x-internal-response"),
        undefined,
        "Headers nominated by upstream Connection must not reach the client",
      );

      assert.equal(
        res.getHeader("x-debug-response"),
        undefined,
        "All dynamically nominated response headers must be filtered",
      );

      assert.deepEqual(JSON.parse(res.body.toString()), {
        message: "hello from upstream",
      });

      console.log(
        "  -> PASS: GET request, status, headers, and body preserved\n",
      );
    }

    // ---------------------------------------------
    // TEST 3: Dynamic route forwarding
    // ---------------------------------------------
    {
      console.log("[Test 3] Dynamic route forwarding");

      const req = createMockReq({
        upstreamUrl: upstream.baseUrl,
        url: "/users/42/orders/900",
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);

      const lastReq = upstream.getLastRequest();

      assert.equal(lastReq.url, "/users/42/orders/900");

      console.log("  -> PASS: Dynamic route forwarded correctly\n");
    }

    // ---------------------------------------------
    // TEST 4: POST body forwarding
    // ---------------------------------------------
    {
      console.log("[Test 4] POST request with JSON body forwarding");

      const postPayload = {
        name: "Widget A",
        price: 29.99,
        tags: ["new", "sale"],
      };

      upstream.setResponse({
        status: 201,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: "w_101",
          ...postPayload,
        }),
      });

      const req = createMockReq({
        upstreamUrl: upstream.baseUrl,
        method: "POST",
        url: "/products",
        headers: {
          "Content-Type": "application/json",
        },
        body: postPayload,
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);

      const lastReq = upstream.getLastRequest();

      assert.equal(lastReq.method, "POST");

      assert.deepEqual(JSON.parse(lastReq.body), postPayload);

      assert.equal(res.statusCode, 201);

      assert.deepEqual(JSON.parse(res.body.toString()), {
        id: "w_101",
        ...postPayload,
      });

      console.log("  -> PASS: POST body forwarded and 201 response returned\n");
    }

    // ---------------------------------------------
    // TEST 5: Query string preservation
    // ---------------------------------------------
    {
      console.log("[Test 5] Query string preservation");

      const req = createMockReq({
        upstreamUrl: upstream.baseUrl,
        url: "/items?category=electronics&sort=price_desc&limit=25",
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);

      const lastReq = upstream.getLastRequest();

      assert.equal(
        lastReq.url,
        "/items?category=electronics&sort=price_desc&limit=25",
      );

      console.log("  -> PASS: Query string preserved correctly\n");
    }

    // ---------------------------------------------
    // TEST 6: Sensitive and dynamic hop-by-hop header filtering
    // ---------------------------------------------
    {
      console.log(
        "[Test 6] Sensitive and dynamic hop-by-hop headers are not forwarded",
      );

      const req = createMockReq({
        upstreamUrl: upstream.baseUrl,
        url: "/secure-data",
        headers: {
          "x-api-key": "gw_key_123.super_secret_token",
          authorization: "Bearer internal-jwt",
          "user-agent": "AI-Gateway-Client",

          // Connection nominates additional headers that must not
          // be forwarded to the upstream server.
          connection: "keep-alive, X-Internal-Token, X-Debug-Mode",
          "x-internal-token": "internal-secret",
          "x-debug-mode": "enabled",
        },
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);

      const lastReq = upstream.getLastRequest();

      // Gateway credentials must never reach upstream.
      assert.equal(
        lastReq.headers["x-api-key"],
        undefined,
        "X-API-Key must never reach upstream",
      );

      // Static hop-by-hop headers must be removed.
      assert.notEqual(
        lastReq.headers.connection,
        "keep-alive, X-Internal-Token, X-Debug-Mode",
        "The original client Connection header must not reach upstream",
      );

      // Dynamically nominated headers must also be removed.
      assert.equal(
        lastReq.headers["x-internal-token"],
        undefined,
        "Headers nominated by Connection must never reach upstream",
      );

      assert.equal(
        lastReq.headers["x-debug-mode"],
        undefined,
        "All headers nominated by Connection must be removed",
      );

      // Normal end-to-end headers must remain.
      assert.equal(lastReq.headers.authorization, "Bearer internal-jwt");

      assert.equal(lastReq.headers["user-agent"], "AI-Gateway-Client");

      assert.equal(lastReq.headers["x-request-id"], "test-request-id");

      console.log(
        "  -> PASS: Sensitive and dynamically nominated headers filtered\n",
      );
    }

    // ---------------------------------------------
    // TEST 7: Upstream status propagation
    // ---------------------------------------------
    {
      console.log("[Test 7] Upstream status code propagation");

      upstream.setResponse({
        status: 404,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          error: "Item not found upstream",
        }),
      });

      const req = createMockReq({
        upstreamUrl: upstream.baseUrl,
        url: "/missing-item",
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert.equal(error, null);
      assert.equal(res.statusCode, 404);

      assert.deepEqual(JSON.parse(res.body.toString()), {
        error: "Item not found upstream",
      });

      console.log("  -> PASS: Upstream 404 and response body preserved\n");
    }

    // ---------------------------------------------
    // TEST 8: Missing and invalid upstream
    // ---------------------------------------------
    {
      console.log("[Test 8] Missing or invalid upstream configuration");

      const reqMissing = createMockReq({
        upstreamUrl: "",
        url: "/test",
      });

      const resMissing = createMockRes();

      const missingError = await executeMiddleware(
        upstreamProxy,
        reqMissing,
        resMissing,
      );

      assert(missingError instanceof Error);

      const reqInvalid = createMockReq({
        upstreamUrl: "not-a-valid-url-format",
        url: "/test",
      });

      const resInvalid = createMockRes();

      const invalidError = await executeMiddleware(
        upstreamProxy,
        reqInvalid,
        resInvalid,
      );

      assert(invalidError instanceof Error);

      console.log(
        "  -> PASS: Missing and malformed upstream errors forwarded\n",
      );
    }

    // ---------------------------------------------
    // TEST 9: Upstream connection failure
    // ---------------------------------------------
    {
      console.log("[Test 9] Upstream connection failure");

      const req = createMockReq({
        upstreamUrl: "http://127.0.0.1:59999",
        url: "/unavailable-service",
      });

      const res = createMockRes();

      const error = await executeMiddleware(upstreamProxy, req, res);

      assert(error instanceof Error);

      console.log(
        "  -> PASS: Connection failure forwarded through next(error)\n",
      );
    }

    // ---------------------------------------------
    // TEST 10: Dispatcher cleanup
    // ---------------------------------------------
    {
      console.log("[Test 10] Dispatcher cleanup after response consumption");

      let closeCalled = false;

      const cleanupTestProxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response(JSON.stringify({ message: "cleanup test" }), {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          }),

          close: async () => {
            closeCalled = true;
          },
        }),
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/cleanup-test",
      });

      const res = createMockRes();

      const error = await executeMiddleware(cleanupTestProxy, req, res);

      assert.equal(error, null);
      assert.equal(closeCalled, true);

      assert.deepEqual(JSON.parse(res.body.toString()), {
        message: "cleanup test",
      });

      console.log(
        "  -> PASS: Dispatcher close function called after response consumption\n",
      );
    }

    // ---------------------------------------------
    // TEST 11: Response smaller than size limit
    // ---------------------------------------------
    {
      console.log("[Test 11] Response smaller than size limit");

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response("12345678"),
          close: async () => {},
        }),
        maxResponseBytes: 10,
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/small-response",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert.equal(error, null);
      assert.equal(res.body.toString(), "12345678");

      console.log("  -> PASS: Response below limit accepted\n");
    }

    // ---------------------------------------------
    // TEST 12: Response exactly at size limit
    // ---------------------------------------------
    {
      console.log("[Test 12] Response exactly at size limit");

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response("1234567890"),
          close: async () => {},
        }),
        maxResponseBytes: 10,
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/exact-response",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert.equal(error, null);
      assert.equal(res.body.toString(), "1234567890");

      console.log("  -> PASS: Response exactly at limit accepted\n");
    }

    // ---------------------------------------------
    // TEST 13: Response larger than size limit
    // ---------------------------------------------
    {
      console.log("[Test 13] Response larger than size limit");

      let closeCalled = false;

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response("12345678901"),
          close: async () => {
            closeCalled = true;
          },
        }),
        maxResponseBytes: 10,
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/large-response",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert(error instanceof Error);
      assert.equal(error.statusCode, 502);
      assert.equal(error.code, "UPSTREAM_RESPONSE_TOO_LARGE");
      assert.equal(
        error.message,
        "Upstream response exceeded the maximum allowed size",
      );
      assert.equal(closeCalled, true);

      console.log(
        "  -> PASS: Oversized response rejected with 502 and dispatcher closed\n",
      );
    }

    // ---------------------------------------------
    // TEST 14: Response without Content-Length
    // ---------------------------------------------
    {
      console.log("[Test 14] Response without Content-Length");

      let cancelCalled = false;

      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("123456"));
          controller.enqueue(new TextEncoder().encode("78901"));
        },
        cancel() {
          cancelCalled = true;
        },
      });

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response(body),
          close: async () => {},
        }),
        maxResponseBytes: 10,
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/unknown-length",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert(error instanceof Error);
      assert.equal(error.statusCode, 502);
      assert.equal(error.code, "UPSTREAM_RESPONSE_TOO_LARGE");
      assert.equal(cancelCalled, true);

      console.log(
        "  -> PASS: Actual streamed bytes checked without Content-Length\n",
      );
    }

    // ---------------------------------------------
    // TEST 15: Empty upstream response
    // ---------------------------------------------
    {
      console.log("[Test 15] Empty upstream response");

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response(null, { status: 200 }),
          close: async () => {},
        }),
        maxResponseBytes: 10,
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/empty-response",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert.equal(error, null);
      assert.equal(res.body.length, 0);

      console.log("  -> PASS: Empty response handled correctly\n");
    }

    // ---------------------------------------------
    // TEST 16: Dispatcher cleanup after oversized response
    // ---------------------------------------------
    {
      console.log("[Test 16] Dispatcher cleanup after oversized response");

      let closeCalled = false;

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response("12345678901"),
          close: async () => {
            closeCalled = true;
          },
        }),
        maxResponseBytes: 10,
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/oversized-cleanup",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert(error instanceof Error);
      assert.equal(error.code, "UPSTREAM_RESPONSE_TOO_LARGE");
      assert.equal(closeCalled, true);

      console.log(
        "  -> PASS: Dispatcher closed after oversized response rejection\n",
      );
    }

    // ---------------------------------------------
    // TEST 17: Dispatcher cleanup after body timeout
    // ---------------------------------------------
    {
      console.log("[Test 17] Dispatcher cleanup after body timeout");

      let closeCalled = false;

      const timeoutError = new Error("Upstream body timed out");
      timeoutError.name = "TimeoutError";

      const timedOutBody = new ReadableStream({
        start(controller) {
          controller.error(timeoutError);
        },
      });

      const proxy = createUpstreamProxy({
        fetcher: async () => ({
          response: new Response(timedOutBody),
          close: async () => {
            closeCalled = true;
          },
        }),
      });

      const req = createMockReq({
        upstreamUrl: "http://example.com",
        url: "/body-timeout",
      });

      const res = createMockRes();
      const error = await executeMiddleware(proxy, req, res);

      assert.equal(error, timeoutError);
      assert.equal(error.name, "TimeoutError");
      assert.equal(closeCalled, true);

      console.log("  -> PASS: Dispatcher closed after body-read timeout\n");
    }

    console.log("=== All 17 upstreamProxy verification tests PASSED ===");
  } finally {
    await upstream.close();
  }
}

runTests().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
