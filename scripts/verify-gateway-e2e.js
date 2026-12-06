import "dotenv/config";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import mongoose from "mongoose";

import APIKey from "../apps/gateway/src/models/api-key.model.js";
import Project from "../apps/gateway/src/models/project.model.js";
import Route from "../apps/gateway/src/models/route.model.js";
import RequestLog from "../apps/gateway/src/models/request-log.model.js";

import {
  connectDB,
  disconnectDB,
} from "../apps/gateway/src/config/database.js";

import { startMockUpstream } from "./mock-upstream.js";

const GATEWAY_PORT = parseInt(process.env.PORT || "5001", 10);
const GATEWAY_URL = `http://localhost:${GATEWAY_PORT}`;

// Check whether the Gateway server is already running.
async function isGatewayRunning() {
  try {
    const res = await fetch(`${GATEWAY_URL}/api/health`, {
      signal: AbortSignal.timeout(1500),
    });

    return res.status === 200;
  } catch {
    return false;
  }
}

// Request logging is asynchronous, so wait for MongoDB persistence.
async function waitForRequestLog(requestId, timeoutMs = 5000) {
  const startTime = Date.now();

  while (Date.now() - startTime < timeoutMs) {
    const log = await RequestLog.findOne({ requestId });

    if (log) {
      return log;
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  return null;
}

async function runGatewayE2EVerification() {
  console.log("=== Gateway E2E Verification ===\n");

  // Ensure Gateway server is running.
  const running = await isGatewayRunning();

  if (!running) {
    console.error(
      "Please start the Gateway server before running this verification:",
    );
    console.error("  node apps/gateway/src/server.js\n");
    process.exit(1);
  }

  // Connect to the real MongoDB database.
  await connectDB();

  let mockUpstream = null;

  const createdProjectIds = [];
  const createdApiKeyIds = [];
  const createdRouteIds = [];

  try {
    // ---------------------------------------------------------------
    // 1. Start local mock upstream
    // ---------------------------------------------------------------

    mockUpstream = await startMockUpstream();

    const upstreamUrl = `http://localhost:${mockUpstream.port}`;

    // ---------------------------------------------------------------
    // 2. Create isolated test data in MongoDB
    // ---------------------------------------------------------------

    const testId = Date.now();

    const testSecret = `sec_e2e_${testId}_${Math.random().toString(36).substring(2, 10)}`;

    const hashedSecret = await bcrypt.hash(testSecret, 10);

    const testOwnerId = new mongoose.Types.ObjectId();

    // Active project.
    const activeProject = await Project.create({
      name: `Gateway E2E Test Project ${testId}`,
      description: "Temporary test project for Gateway E2E verification",
      status: "active",
      upstream: upstreamUrl,
      ownerId: testOwnerId,
    });

    createdProjectIds.push(activeProject._id);

    // Inactive project.
    const inactiveProject = await Project.create({
      name: `Gateway E2E Inactive Project ${testId}`,
      description: "Temporary inactive test project",
      status: "disabled",
      upstream: upstreamUrl,
      ownerId: testOwnerId,
    });

    createdProjectIds.push(inactiveProject._id);

    // Active API key for active project.
    const activeKeyId = `gw_key_active_${testId}`;

    const activeApiKey = await APIKey.create({
      keyId: activeKeyId,
      projectId: activeProject._id,
      secretHash: hashedSecret,
      status: "active",
    });

    createdApiKeyIds.push(activeApiKey._id);

    // Active API key for inactive project.
    const inactiveProjKeyId = `gw_key_inactproj_${testId}`;

    const inactiveProjApiKey = await APIKey.create({
      keyId: inactiveProjKeyId,
      projectId: inactiveProject._id,
      secretHash: hashedSecret,
      status: "active",
    });

    createdApiKeyIds.push(inactiveProjApiKey._id);

    // Route for active project.
    // upstreamUrl is required by the Route schema.
    const route = await Route.create({
      projectId: activeProject._id,
      path: "/users/123",
      method: "GET",
      upstreamUrl,
    });

    createdRouteIds.push(route._id);

    // Authentication headers.
    const validAuthHeader = `${activeKeyId}.${testSecret}`;
    const invalidSecretHeader = `${activeKeyId}.wrong_secret`;
    const inactiveProjAuthHeader = `${inactiveProjKeyId}.${testSecret}`;

    // ---------------------------------------------------------------
    // TEST 1: Valid API key + active project + matched route
    // Also verifies actual MongoDB request-log persistence.
    // ---------------------------------------------------------------

    {
      console.log("[Test 1] Valid API key + active project + matched route");

      mockUpstream.clearRequests();

      const res = await fetch(`${GATEWAY_URL}/users/123`, {
        headers: {
          "X-API-Key": validAuthHeader,
        },
      });

      const body = await res.json();

      const requestCount = mockUpstream.getRequestCount();
      const lastReq = mockUpstream.getLastRequest();

      // Gateway response assertions.
      assert.equal(res.status, 200, "Expected HTTP 200");

      assert.equal(
        body.source,
        "mock-upstream",
        "Response must come from mock upstream",
      );

      assert.equal(body.success, true, "Expected success: true");

      assert.equal(
        body.message,
        "Request reached upstream",
        "Expected matching upstream message",
      );

      // Upstream assertions.
      assert.equal(
        requestCount,
        1,
        "Mock upstream must receive exactly one request",
      );

      assert.equal(
        lastReq?.url,
        "/users/123",
        "Upstream must receive /users/123",
      );

      assert.equal(
        lastReq?.headers["x-api-key"],
        undefined,
        "Sensitive X-API-Key must not be forwarded",
      );

      console.log("PASS: Gateway returned HTTP 200");
      console.log("PASS: Response came from mock upstream");
      console.log("PASS: Upstream received exactly one request");
      console.log("PASS: API key was not forwarded upstream");

      // -------------------------------------------------------------
      // Actual MongoDB request-log persistence verification
      // -------------------------------------------------------------

      const requestId = res.headers.get("X-Request-ID");

      assert.ok(requestId, "Response must contain X-Request-ID");

      const persistedLog = await waitForRequestLog(requestId);

      assert.ok(persistedLog, "Request log must be persisted in MongoDB");

      assert.equal(
        persistedLog.requestId,
        requestId,
        "Persisted request ID must match response request ID",
      );

      assert.equal(
        persistedLog.projectId.toString(),
        activeProject._id.toString(),
        "Persisted log must contain the correct project ID",
      );

      assert.equal(
        persistedLog.apiKeyId,
        activeKeyId,
        "Persisted log must contain the correct API key ID",
      );

      assert.equal(
        persistedLog.routeId.toString(),
        route._id.toString(),
        "Persisted log must contain the correct route ID",
      );

      assert.equal(persistedLog.method, "GET", "Persisted method must be GET");

      assert.equal(
        persistedLog.path,
        "/users/123",
        "Persisted path must be /users/123",
      );

      assert.equal(
        persistedLog.statusCode,
        200,
        "Persisted status code must be 200",
      );

      assert.ok(
        persistedLog.durationMs >= 0,
        "Persisted duration must be non-negative",
      );

      assert.ok(
        persistedLog.createdAt,
        "Persisted log must have a creation timestamp",
      );

      console.log("PASS: X-Request-ID returned in response");
      console.log("PASS: Request log persisted in MongoDB");
      console.log("PASS: Correct project ID persisted");
      console.log("PASS: Correct API key ID persisted");
      console.log("PASS: Correct route ID persisted");
      console.log("PASS: Method, path and status code persisted\n");
    }

    // ---------------------------------------------------------------
    // TEST 2: Valid API key + unmatched route
    // ---------------------------------------------------------------

    {
      console.log("[Test 2] Valid API key + unmatched route");

      mockUpstream.clearRequests();

      const res = await fetch(`${GATEWAY_URL}/users/does-not-exist`, {
        headers: {
          "X-API-Key": validAuthHeader,
        },
      });

      const body = await res.json();

      const requestCount = mockUpstream.getRequestCount();

      assert.equal(res.status, 404, "Expected HTTP 404 for unmatched route");

      assert.equal(
        body.error?.code,
        "ROUTE_NOT_FOUND",
        "Expected ROUTE_NOT_FOUND code",
      );

      assert.equal(
        requestCount,
        0,
        "Upstream must not receive request on unmatched route",
      );

      console.log("PASS: 404 ROUTE_NOT_FOUND");
      console.log("PASS: Upstream was not reached\n");
    }

    // ---------------------------------------------------------------
    // TEST 3: Invalid API secret
    // ---------------------------------------------------------------

    {
      console.log("[Test 3] Invalid API secret");

      mockUpstream.clearRequests();

      const res = await fetch(`${GATEWAY_URL}/users/123`, {
        headers: {
          "X-API-Key": invalidSecretHeader,
        },
      });

      const body = await res.json();

      const requestCount = mockUpstream.getRequestCount();

      assert.equal(res.status, 401, "Expected HTTP 401 for invalid secret");

      assert.equal(
        body.error?.code,
        "UNAUTHORIZED",
        "Expected UNAUTHORIZED code",
      );

      assert.equal(
        requestCount,
        0,
        "Upstream must not receive request on invalid secret",
      );

      console.log("PASS: 401 UNAUTHORIZED");
      console.log("PASS: Upstream was not reached\n");
    }

    // ---------------------------------------------------------------
    // TEST 4: Inactive project
    // ---------------------------------------------------------------

    {
      console.log("[Test 4] Inactive project");

      mockUpstream.clearRequests();

      const res = await fetch(`${GATEWAY_URL}/users/123`, {
        headers: {
          "X-API-Key": inactiveProjAuthHeader,
        },
      });

      const body = await res.json();

      const requestCount = mockUpstream.getRequestCount();

      assert.equal(res.status, 403, "Expected HTTP 403 for inactive project");

      assert.equal(
        body.error?.code,
        "PROJECT_DISABLED",
        "Expected PROJECT_DISABLED code",
      );

      assert.equal(
        requestCount,
        0,
        "Upstream must not receive request on inactive project",
      );

      console.log("PASS: 403 PROJECT_DISABLED");
      console.log("PASS: Upstream was not reached\n");
    }

    console.log("=== Gateway E2E Verification PASSED ===\n");
  } finally {
    // ---------------------------------------------------------------
    // Cleanup temporary MongoDB records
    // ---------------------------------------------------------------

    console.log("[Cleanup] Removing test documents from MongoDB...");

    try {
      // Delete request logs before deleting their referenced records.
      if (createdProjectIds.length > 0) {
        await RequestLog.deleteMany({
          projectId: {
            $in: createdProjectIds,
          },
        });
      }

      if (createdApiKeyIds.length > 0) {
        await APIKey.deleteMany({
          _id: {
            $in: createdApiKeyIds,
          },
        });
      }

      if (createdRouteIds.length > 0) {
        await Route.deleteMany({
          _id: {
            $in: createdRouteIds,
          },
        });
      }

      if (createdProjectIds.length > 0) {
        await Project.deleteMany({
          _id: {
            $in: createdProjectIds,
          },
        });
      }

      console.log("[Cleanup] Test data successfully removed.");
    } catch (cleanupErr) {
      console.error("[Cleanup] Error removing test data:", cleanupErr.message);
    }

    // Close mock upstream server.
    if (mockUpstream) {
      console.log("[Cleanup] Closing mock upstream server...");

      await mockUpstream.close();
    }

    // Disconnect MongoDB.
    console.log("[Cleanup] Disconnecting from MongoDB...");

    await disconnectDB();
  }
}

// Execute verification.
runGatewayE2EVerification().catch((err) => {
  console.error("\n=== Gateway E2E Verification FAILED ===");
  console.error(err);

  process.exitCode = 1;
});
