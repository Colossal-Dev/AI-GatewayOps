import assert from "node:assert/strict";
import { createServer } from "node:http";
import errorHandler from "../apps/gateway/src/middleware/errorHandler.js";

const server = createServer((req, res) => {
  // Test server is not used; the handler is tested directly.
});

function testErrorHandler(
  error,
  expectedStatus,
  expectedCode,
  expectedMessage,
) {
  let actualStatus;
  let actualBody;

  const req = {
    method: "GET",
    originalUrl: "/proxy/test",
    url: "/proxy/test",
  };

  const res = {
    status(statusCode) {
      actualStatus = statusCode;
      return this;
    },
    json(body) {
      actualBody = body;
      return this;
    },
  };

  const originalConsoleError = console.error;
  console.error = () => {};

  try {
    errorHandler(error, req, res, () => {});

    assert.equal(actualStatus, expectedStatus);
    assert.equal(actualBody.success, false);
    assert.equal(actualBody.error.code, expectedCode);
    assert.equal(actualBody.error.message, expectedMessage);
  } finally {
    console.error = originalConsoleError;
  }
}

async function runTests() {
  console.log("=== Gateway Error Handler Verification ===");

  console.log("\n[Test 1] Undici header timeout");
  testErrorHandler(
    Object.assign(new Error("Headers timeout"), {
      code: "UND_ERR_HEADERS_TIMEOUT",
    }),
    504,
    "UPSTREAM_TIMEOUT",
    "Upstream service timed out",
  );
  console.log("  -> PASS: Header timeout mapped to 504");

  console.log("\n[Test 2] Undici body inactivity timeout");
  testErrorHandler(
    Object.assign(new Error("Body timeout"), {
      code: "UND_ERR_BODY_TIMEOUT",
    }),
    504,
    "UPSTREAM_TIMEOUT",
    "Upstream service timed out",
  );
  console.log("  -> PASS: Body timeout mapped to 504");

  console.log("\n[Test 3] Wrapped timeout error");
  testErrorHandler(
    Object.assign(new TypeError("fetch failed"), {
      cause: Object.assign(new Error("Headers timeout"), {
        code: "UND_ERR_HEADERS_TIMEOUT",
      }),
    }),
    504,
    "UPSTREAM_TIMEOUT",
    "Upstream service timed out",
  );
  console.log("  -> PASS: Wrapped timeout mapped to 504");

  console.log("\n[Test 4] Upstream connection refused");
  testErrorHandler(
    Object.assign(new Error("Connection refused"), {
      code: "ECONNREFUSED",
    }),
    502,
    "ECONNREFUSED",
    "Upstream service is unreachable or unavailable",
  );
  console.log("  -> PASS: Connection failure mapped to 502");

  console.log("\n[Test 5] Unexpected internal error");
  testErrorHandler(
    new Error("Unexpected internal error"),
    500,
    "INTERNAL_SERVER_ERROR",
    "Unexpected internal error",
  );
  console.log("  -> PASS: Internal error mapped to 500");

  console.log("\n=== ALL 5 ERROR HANDLER TESTS PASSED ===");
}

try {
  await runTests();
} catch (error) {
  console.error("\nERROR HANDLER VERIFICATION FAILED");
  console.error(error);
  process.exitCode = 1;
} finally {
  await new Promise((resolve) => server.close(resolve));
}
