import http from "node:http";
import assert from "node:assert/strict";
import upstreamProxy from "../apps/gateway/src/middleware/upstreamProxy.js";

let connectionCount = 0;
let requestCount = 0;

const server = http.createServer((req, res) => {
  requestCount++;
  res.end("This request should never reach the server");
});

server.on("connection", () => {
  connectionCount++;
});

function createMockResponse() {
  return {
    headers: {},
    statusCode: null,
    body: null,

    set(name, value) {
      this.headers[name] = value;
      return this;
    },

    status(code) {
      this.statusCode = code;
      return this;
    },

    send(body) {
      this.body = body;
      return this;
    },

    end(body) {
      this.body = body;
      return this;
    },
  };
}

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address();

  const req = {
    method: "GET",
    originalUrl: "/proxy/private-check",
    headers: {},
    requestId: "production-ssrf-test",
    routeConfig: {
      upstreamUrl: `http://127.0.0.1:${port}`,
      cache: {
        enabled: false,
      },
    },
  };

  const res = createMockResponse();

  let nextError = null;

  await upstreamProxy(req, res, (error) => {
    nextError = error;
  });

  assert.ok(
    nextError instanceof Error,
    "Expected production proxy to reject the private IP",
  );
  assert.match(
    nextError.message,
    /not allowed|prohibited/i,
    "Expected a private-IP rejection error",
  );

  assert.equal(requestCount, 0, "Private upstream received an HTTP request");
  assert.equal(
    connectionCount,
    0,
    "Production proxy opened a connection to the private server",
  );

  console.log("PASS: Production proxy rejected the private IP");
  console.log("PASS: No HTTP request reached the private server");
  console.log("PASS: No TCP connection reached the private server");
  console.log("Error:", nextError.message);
} catch (error) {
  console.error("FAIL:", error);
  process.exitCode = 1;
} finally {
  if (server.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
}
