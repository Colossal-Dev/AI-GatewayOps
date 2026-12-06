import http from "node:http";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import mongoose from "mongoose";

import app from "../apps/platform-api/src/app.js";
import { connectDB, disconnectDB } from "../apps/platform-api/src/config/db.js";

import User from "../apps/platform-api/src/models/User.js";
import Project from "../apps/platform-api/src/models/Project.js";
import RefreshSession from "../apps/platform-api/src/models/RefreshSession.js";

import RequestLog from "../apps/gateway/src/models/request-log.model.js";

let server;
let baseUrl;

const createdUserIds = [];
const createdProjectIds = [];

async function apiRequest(endpoint, { method = "GET", token, body } = {}) {
  const headers = {};

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();

  let responseBody = {};

  try {
    responseBody = text ? JSON.parse(text) : {};
  } catch {
    responseBody = { raw: text };
  }

  return {
    status: response.status,
    body: responseBody,
  };
}

async function registerAndLogin(email, fullName) {
  const password = "Password123!Secure";

  const registration = await apiRequest("/api/auth/register", {
    method: "POST",
    body: { email, password, fullName },
  });

  assert.equal(registration.status, 201, `Registration failed for ${email}`);

  const userId = registration.body.data.user.id;
  createdUserIds.push(userId);

  const login = await apiRequest("/api/auth/login", {
    method: "POST",
    body: { email, password },
  });

  assert.equal(login.status, 200, `Login failed for ${email}`);

  const token = login.body.data.accessToken;
  assert.ok(token, `Missing access token for ${email}`);

  return { userId, token };
}

async function createProject(token, name) {
  const response = await apiRequest("/api/projects", {
    method: "POST",
    token,
    body: {
      name,
      upstream: "http://localhost:8080",
      description: "Analytics integration test project",
      status: "active",
    },
  });

  assert.equal(response.status, 201, `Project creation failed: ${name}`);

  const project = response.body.data.project;
  const projectId = project.id || project._id;

  assert.ok(projectId, "Project ID missing");

  createdProjectIds.push(projectId);

  return projectId;
}

function startOfUtcDay(daysAgo = 0) {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() - daysAgo);
  return date;
}

function dateQuery(from, to, extra = "") {
  const params = new URLSearchParams({
    from: from.toISOString(),
    to: to.toISOString(),
  });

  if (extra) {
    const extraParams = new URLSearchParams(extra);

    for (const [key, value] of extraParams) {
      params.set(key, value);
    }
  }

  return `?${params.toString()}`;
}

async function insertTestLogs(projectAId, projectBId) {
  const yesterday = startOfUtcDay(1);
  const today = startOfUtcDay(0);

  const logs = [
    {
      projectId: projectAId,
      requestId: `analytics-test-a-${Date.now()}-1`,
      method: "GET",
      path: "/users",
      statusCode: 200,
      durationMs: 120,
      cacheStatus: "HIT",
      createdAt: new Date(yesterday.getTime() + 10 * 60 * 60 * 1000),
    },
    {
      projectId: projectAId,
      requestId: `analytics-test-a-${Date.now()}-2`,
      method: "POST",
      path: "/users",
      statusCode: 500,
      durationMs: 300,
      cacheStatus: "MISS",
      createdAt: new Date(today.getTime() + 10 * 60 * 60 * 1000),
    },
    {
      projectId: projectAId,
      requestId: `analytics-test-a-${Date.now()}-3`,
      method: "GET",
      path: "/products",
      statusCode: 404,
      durationMs: 80,
      cacheStatus: "BYPASS",
      createdAt: new Date(today.getTime() + 11 * 60 * 60 * 1000),
    },
    {
      projectId: projectBId,
      requestId: `analytics-test-b-${Date.now()}-1`,
      method: "GET",
      path: "/orders",
      statusCode: 201,
      durationMs: 150,
      cacheStatus: "HIT",
      createdAt: new Date(today.getTime() + 12 * 60 * 60 * 1000),
    },
  ];

  await RequestLog.insertMany(logs);

  return logs;
}

async function runAnalyticsVerification() {
  console.log("\n================================================");
  console.log("       ANALYTICS API VERIFICATION SUITE");
  console.log("================================================\n");

  await connectDB();

  server = http.createServer(app);

  await new Promise((resolve) => server.listen(0, resolve));

  baseUrl = `http://127.0.0.1:${server.address().port}`;

  console.log(`[Test Server] ${baseUrl}\n`);

  const timestamp = Date.now();

  try {
    // ------------------------------------------------
    // SETUP
    // ------------------------------------------------

    console.log("[Setup] Creating test users...");

    const userA = await registerAndLogin(
      `analytics.a.${timestamp}@gatewayops.test`,
      "Analytics User A",
    );

    const userB = await registerAndLogin(
      `analytics.b.${timestamp}@gatewayops.test`,
      "Analytics User B",
    );

    const emptyUser = await registerAndLogin(
      `analytics.empty.${timestamp}@gatewayops.test`,
      "Analytics Empty User",
    );

    const adminPasswordHash = await bcrypt.hash("Password123!Secure", 10);

    const admin = await User.create({
      email: `analytics.admin.${timestamp}@gatewayops.test`,
      passwordHash: adminPasswordHash,
      fullName: "Analytics Admin",
      role: "admin",
      isActive: true,
    });

    createdUserIds.push(admin._id.toString());

    const adminLogin = await apiRequest("/api/auth/login", {
      method: "POST",
      body: {
        email: admin.email,
        password: "Password123!Secure",
      },
    });

    assert.equal(adminLogin.status, 200);

    const adminToken = adminLogin.body.data.accessToken;
    assert.ok(adminToken);

    console.log("  ✓ Three developers and one admin authenticated");

    // ------------------------------------------------
    // CREATE PROJECTS
    // ------------------------------------------------

    console.log("\n[Setup] Creating test projects...");

    const projectAId = await createProject(userA.token, "Analytics Project A");
    const projectBId = await createProject(userB.token, "Analytics Project B");

    console.log("  ✓ Projects created through Control Plane API");

    // ------------------------------------------------
    // INSERT REQUEST LOGS
    // ------------------------------------------------

    console.log("\n[Setup] Inserting controlled request logs...");

    await insertTestLogs(projectAId, projectBId);

    const from = startOfUtcDay(7);
    const to = startOfUtcDay(-1);

    const query = dateQuery(from, to);

    console.log("  ✓ Four request logs inserted into MongoDB");

    // ------------------------------------------------
    // TEST 1: AUTHENTICATION
    // ------------------------------------------------

    console.log("\n[TEST 1] Unauthenticated analytics request -> 401");

    const unauthenticated = await apiRequest(`/api/analytics/overview${query}`);

    assert.equal(unauthenticated.status, 401);

    console.log("  ✓ Unauthenticated request rejected");

    // ------------------------------------------------
    // TEST 2: USER A OVERVIEW
    // ------------------------------------------------

    console.log("\n[TEST 2] User A analytics overview");

    const overviewA = await apiRequest(`/api/analytics/overview${query}`, {
      token: userA.token,
    });

    assert.equal(overviewA.status, 200);

    const statsA = overviewA.body.data.overview;

    assert.equal(statsA.totalRequests, 3);
    assert.equal(statsA.successfulRequests, 1);
    assert.equal(statsA.errorRequests, 2);
    assert.equal(statsA.successRate, 33.33);
    assert.equal(statsA.errorRate, 66.67);
    assert.equal(statsA.averageLatencyMs, 166.67);
    assert.equal(statsA.cacheHits, 1);

    console.log(
      "  ✓ Total, success/error rates, latency and cache hits correct",
    );

    // ------------------------------------------------
    // TEST 3: REQUEST VOLUME
    // ------------------------------------------------

    console.log("\n[TEST 3] Request volume aggregation");

    const volume = await apiRequest(`/api/analytics/requests${query}`, {
      token: userA.token,
    });

    assert.equal(volume.status, 200);
    assert.equal(volume.body.data.length, 2);

    const totalVolume = volume.body.data.reduce(
      (sum, item) => sum + item.totalRequests,
      0,
    );

    assert.equal(totalVolume, 3);

    console.log("  ✓ Daily request volume grouped correctly");

    // ------------------------------------------------
    // TEST 4: STATUS CODE DISTRIBUTION
    // ------------------------------------------------

    console.log("\n[TEST 4] HTTP status-code distribution");

    const statusResponse = await apiRequest(
      `/api/analytics/status-codes${query}`,
      { token: userA.token },
    );

    assert.equal(statusResponse.status, 200);

    const statusCodes = statusResponse.body.data;

    assert.equal(statusCodes.length, 3);

    const statusMap = new Map(
      statusCodes.map((item) => [item.statusCode, item.count]),
    );

    assert.equal(statusMap.get(200), 1);
    assert.equal(statusMap.get(404), 1);
    assert.equal(statusMap.get(500), 1);

    console.log("  ✓ Status-code distribution correct");

    // ------------------------------------------------
    // TEST 5: RECENT REQUESTS
    // ------------------------------------------------

    console.log("\n[TEST 5] Recent requests and limit");

    const recent = await apiRequest(
      `/api/analytics/recent-requests${dateQuery(from, to, "limit=2")}`,
      { token: userA.token },
    );

    assert.equal(recent.status, 200);
    assert.equal(recent.body.data.length, 2);

    for (const item of recent.body.data) {
      assert.equal(item.projectId.toString(), projectAId.toString());
    }

    console.log("  ✓ Recent requests limited and project-scoped");

    // ------------------------------------------------
    // TEST 6: INVALID LIMIT
    // ------------------------------------------------

    console.log("\n[TEST 6] Invalid recent-request limit -> 400");

    const invalidLimit = await apiRequest(
      `/api/analytics/recent-requests${dateQuery(from, to, "limit=101")}`,
      { token: userA.token },
    );

    assert.equal(invalidLimit.status, 400);

    console.log("  ✓ Invalid limit rejected");

    // ------------------------------------------------
    // TEST 7: INVALID DATE
    // ------------------------------------------------

    console.log("\n[TEST 7] Invalid date -> 400");

    const invalidDate = await apiRequest(
      "/api/analytics/overview?from=invalid-date",
      { token: userA.token },
    );

    assert.equal(invalidDate.status, 400);

    console.log("  ✓ Invalid date rejected");

    // ------------------------------------------------
    // TEST 8: DATE RANGE OVER 90 DAYS
    // ------------------------------------------------

    console.log("\n[TEST 8] Date range over 90 days -> 400");

    const tooLargeRange = await apiRequest(
      dateQuery(
        new Date(Date.now() - 100 * 24 * 60 * 60 * 1000),
        new Date(),
      ).replace("?", "/api/analytics/overview?"),
      { token: userA.token },
    );

    assert.equal(tooLargeRange.status, 400);

    console.log("  ✓ Oversized date range rejected");

    // ------------------------------------------------
    // TEST 9: CROSS-TENANT GLOBAL ISOLATION
    // ------------------------------------------------

    console.log("\n[TEST 9] User B cannot see User A request logs");

    const overviewB = await apiRequest(`/api/analytics/overview${query}`, {
      token: userB.token,
    });

    assert.equal(overviewB.status, 200);
    assert.equal(overviewB.body.data.overview.totalRequests, 1);

    console.log("  ✓ User B sees only their own project analytics");

    // ------------------------------------------------
    // TEST 10: PROJECT ANALYTICS
    // ------------------------------------------------

    console.log("\n[TEST 10] Project-specific analytics");

    const projectAnalytics = await apiRequest(
      `/api/projects/${projectAId}/analytics/overview${query}`,
      { token: userA.token },
    );

    assert.equal(projectAnalytics.status, 200);
    assert.equal(projectAnalytics.body.data.overview.totalRequests, 3);

    console.log("  ✓ Project-specific overview correct");

    // ------------------------------------------------
    // TEST 11: CROSS-TENANT PROJECT ACCESS
    // ------------------------------------------------

    console.log("\n[TEST 11] User B accessing User A project -> 403");

    const forbidden = await apiRequest(
      `/api/projects/${projectAId}/analytics/overview${query}`,
      { token: userB.token },
    );

    assert.equal(forbidden.status, 403);

    console.log("  ✓ Cross-tenant project analytics blocked");

    // ------------------------------------------------
    // TEST 12: EMPTY USER
    // ------------------------------------------------

    console.log("\n[TEST 12] User with no projects");

    const emptyOverview = await apiRequest(`/api/analytics/overview${query}`, {
      token: emptyUser.token,
    });

    assert.equal(emptyOverview.status, 200);
    assert.equal(emptyOverview.body.data.overview.totalRequests, 0);
    assert.equal(emptyOverview.body.data.overview.successRate, 0);
    assert.deepEqual(emptyOverview.body.data.requests, []);
    assert.deepEqual(emptyOverview.body.data.statusCodes, []);
    assert.deepEqual(emptyOverview.body.data.recentRequests, []);

    console.log("  ✓ Empty dataset returns zero statistics");

    // ------------------------------------------------
    // TEST 13: ADMIN ACCESS
    // ------------------------------------------------

    console.log("\n[TEST 13] Admin analytics access");

    const adminOverview = await apiRequest(`/api/analytics/overview${query}`, {
      token: adminToken,
    });

    assert.equal(adminOverview.status, 200);

    const adminRecent = adminOverview.body.data.recentRequests;

    const visibleProjectIds = new Set(
      adminRecent.map((item) => item.projectId.toString()),
    );

    assert.ok(visibleProjectIds.has(projectAId.toString()));
    assert.ok(visibleProjectIds.has(projectBId.toString()));

    console.log("  ✓ Admin can see analytics across both projects");

    console.log("\n================================================");
    console.log("  ALL 13 ANALYTICS VERIFICATIONS PASSED!");
    console.log("================================================\n");
  } finally {
    console.log("[Cleanup] Removing analytics test data...");

    try {
      if (createdProjectIds.length > 0) {
        await RequestLog.deleteMany({
          projectId: { $in: createdProjectIds },
        });

        await Project.deleteMany({
          _id: { $in: createdProjectIds },
        });
      }

      if (createdUserIds.length > 0) {
        await RefreshSession.deleteMany({
          userId: { $in: createdUserIds },
        });

        await User.deleteMany({
          _id: { $in: createdUserIds },
        });
      }

      console.log("[Cleanup] Test data removed");
    } catch (error) {
      console.error("[Cleanup] Failed:", error.message);
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log("[Cleanup] Test server closed");
    }

    await disconnectDB();
  }
}

runAnalyticsVerification().catch((error) => {
  console.error("\n❌ ANALYTICS VERIFICATION FAILED:", error);
  process.exitCode = 1;
});
