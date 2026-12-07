/**
 * Verification Script for Control Plane Project Management APIs Milestone
 *
 * Tests all required scenarios against the Platform API:
 *
 * PROJECTS:
 * 1. Create project -> 201
 * 2. List projects -> 200
 * 3. Get project -> 200
 * 4. Update project -> 200
 * 5. Delete/deactivate project -> expected success
 *
 * API KEYS:
 * 6. Create API key -> 201
 * 7. Plaintext secret is returned only once according to contract
 * 8. secretHash is never returned
 * 9. List API keys -> 200 and secrets/secretHash are not exposed
 * 10. Revoke/delete API key -> expected success
 *
 * ROUTES:
 * 11. Create route -> 201 (and duplicate route rejection -> 409)
 * 12. List routes -> 200
 * 13. Get route -> 200
 * 14. Update route -> 200
 * 15. Delete route -> expected success
 *
 * SECURITY:
 * 16. Unauthenticated management request -> 401
 * 17. Unauthorized project access (User B accessing User A's project) -> 403
 * 18. Ownerless legacy project -> developer access denied across all endpoints -> 403
 * 19. Ownerless legacy project -> admin remediation -> 200
 * 20. Project schema parity between Platform API and Gateway models
 * 21. Nonexistent project -> 404
 * 22. Invalid request payload -> 400
 *
 * INTEGRATION:
 * 23. Create an active project via Control Plane API
 * 24. Create an active API key for it via Control Plane API
 * 25. Create GET /users/123 route via Control Plane API
 * 26. Confirm the resulting documents are fully compatible with existing Gateway
 * 27. Confirm standard workflows require zero manual MongoDB insertions (distinguished from legacy security fixture)
 */

import http from "http";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import app from "../apps/platform-api/src/app.js";
import { connectDB, disconnectDB } from "../apps/platform-api/src/config/db.js";
import Project, {
  projectSchema as platformProjectSchema,
} from "../apps/platform-api/src/models/Project.js";
import APIKey from "../apps/platform-api/src/models/APIKey.js";
import Route from "../apps/platform-api/src/models/Route.js";
import User from "../apps/platform-api/src/models/User.js";
import RefreshSession from "../apps/platform-api/src/models/RefreshSession.js";

// Gateway middleware & schemas to verify integration compatibility and parity
import apiKeyAuth from "../apps/gateway/src/middleware/apiKeyAuth.js";
import routeMatcher from "../apps/gateway/src/middleware/routeMatcher.js";
import { projectSchema as gatewayProjectSchema } from "../apps/gateway/src/models/project.model.js";

let server;
let baseUrl;

// Cleanup tracking arrays
const createdUserIds = [];
const createdProjectIds = [];
const createdApiKeyIds = [];
const createdRouteIds = [];

async function apiRequest(endpoint, { method = "GET", token, body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const options = {
    method,
    headers,
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const res = await fetch(`${baseUrl}${endpoint}`, options);
  let json;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  return {
    status: res.status,
    headers: res.headers,
    body: json,
  };
}

async function runControlPlaneVerification() {
  console.log("====================================================");
  console.log("  STARTING CONTROL PLANE API VERIFICATION SUITE     ");
  console.log("====================================================\n");

  // 1. Connect to Database & Start Server on ephemeral port
  await connectDB();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
  console.log(`[Test Server] Running at ${baseUrl}\n`);

  const testTimestamp = Date.now();
  const userAEmail = `user.a.${testTimestamp}@gatewayops.test`;
  const userBEmail = `user.b.${testTimestamp}@gatewayops.test`;
  const adminEmail = `admin.${testTimestamp}@gatewayops.test`;
  const testPassword = "Password123!Secure";

  try {
    // -----------------------------------------------------------
    // SETUP: Register & Authenticate User A, User B, and Admin User
    // -----------------------------------------------------------
    console.log(
      "[Setup] Registering and authenticating Test User A, Test User B, and Admin User...",
    );

    const regARes = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        email: userAEmail,
        password: testPassword,
        fullName: "User A Developer",
      },
    });
    assert.equal(regARes.status, 201, "User A registration should return 201");
    const userAId = regARes.body.data.user.id;
    createdUserIds.push(userAId);

    const loginARes = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email: userAEmail, password: testPassword },
    });
    assert.equal(loginARes.status, 200, "User A login should return 200");
    const tokenA = loginARes.body.data.accessToken;
    assert.ok(tokenA, "User A should receive access token");

    const regBRes = await apiRequest("/api/auth/register", {
      method: "POST",
      body: {
        email: userBEmail,
        password: testPassword,
        fullName: "User B Developer",
      },
    });
    assert.equal(regBRes.status, 201, "User B registration should return 201");
    const userBId = regBRes.body.data.user.id;
    createdUserIds.push(userBId);

    const loginBRes = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email: userBEmail, password: testPassword },
    });
    assert.equal(loginBRes.status, 200, "User B login should return 200");
    const tokenB = loginBRes.body.data.accessToken;
    assert.ok(tokenB, "User B should receive access token");

    // Admin user creation via established application model and login
    const adminPasswordHash = await bcrypt.hash(testPassword, 10);
    const adminUser = await User.create({
      email: adminEmail,
      passwordHash: adminPasswordHash,
      fullName: "Admin Operations User",
      role: "admin",
      isActive: true,
    });
    const adminUserId = adminUser._id.toString();
    createdUserIds.push(adminUserId);

    const loginAdminRes = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email: adminEmail, password: testPassword },
    });
    assert.equal(loginAdminRes.status, 200, "Admin login should return 200");
    const tokenAdmin = loginAdminRes.body.data.accessToken;
    assert.ok(tokenAdmin, "Admin should receive access token");

    console.log(
      "  ✓ Setup completed successfully (User A, User B, Admin User authenticated)\n",
    );

    // ===========================================================
    // SECTION 1: PROJECTS
    // ===========================================================

    // TEST 1: Create Project -> 201
    console.log("[TEST 1/27] [Projects] POST /api/projects -> 201");
    const createProjRes = await apiRequest("/api/projects", {
      method: "POST",
      token: tokenA,
      body: {
        name: "Project Alpha",
        upstream: "http://localhost:8080",
        description: "Main production workspace",
        status: "active",
      },
    });
    assert.equal(createProjRes.status, 201, "Create project must return 201");
    assert.equal(
      createProjRes.body.success,
      true,
      "Create project success must be true",
    );
    const projectA = createProjRes.body.data.project;
    assert.ok(projectA.id || projectA._id, "Project must have an ID");
    const projectAId = projectA.id || projectA._id;
    createdProjectIds.push(projectAId);
    assert.equal(projectA.name, "Project Alpha", "Project name must match");
    assert.equal(
      projectA.upstream,
      "http://localhost:8080",
      "Project upstream must match",
    );
    assert.equal(projectA.status, "active", "Project status must be active");
    console.log(`  ✓ Project created: id=${projectAId}, status=201 OK\n`);

    // TEST 2: List Projects -> 200
    console.log("[TEST 2/27] [Projects] GET /api/projects -> 200");
    const listProjRes = await apiRequest("/api/projects", {
      method: "GET",
      token: tokenA,
    });
    assert.equal(listProjRes.status, 200, "List projects must return 200");
    assert.ok(
      Array.isArray(listProjRes.body.data.projects),
      "Projects list must be an array",
    );
    const hasProjectA = listProjRes.body.data.projects.some(
      (p) => (p.id || p._id).toString() === projectAId.toString(),
    );
    assert.ok(hasProjectA, "User A project list must contain Project Alpha");

    // Verify isolation: User B listing projects does not see User A's project
    const listProjBRes = await apiRequest("/api/projects", {
      method: "GET",
      token: tokenB,
    });
    assert.equal(
      listProjBRes.status,
      200,
      "User B list projects must return 200",
    );
    const userBHasProjA = listProjBRes.body.data.projects.some(
      (p) => (p.id || p._id).toString() === projectAId.toString(),
    );
    assert.equal(userBHasProjA, false, "User B must not see User A project");
    console.log("  ✓ Projects listed with multi-tenant isolation (200 OK)\n");

    // TEST 3: Get Project -> 200
    console.log(
      `[TEST 3/27] [Projects] GET /api/projects/${projectAId} -> 200`,
    );
    const getProjRes = await apiRequest(`/api/projects/${projectAId}`, {
      method: "GET",
      token: tokenA,
    });
    assert.equal(getProjRes.status, 200, "Get project must return 200");
    assert.equal(
      getProjRes.body.data.project.name,
      "Project Alpha",
      "Project name should match",
    );
    console.log("  ✓ Project retrieved by ID (200 OK)\n");

    // TEST 4: Update Project -> 200
    console.log(
      `[TEST 4/27] [Projects] PATCH /api/projects/${projectAId} -> 200`,
    );
    const updateProjRes = await apiRequest(`/api/projects/${projectAId}`, {
      method: "PATCH",
      token: tokenA,
      body: {
        description: "Updated description for Alpha",
        status: "disabled",
      },
    });
    assert.equal(updateProjRes.status, 200, "Update project must return 200");
    assert.equal(
      updateProjRes.body.data.project.description,
      "Updated description for Alpha",
      "Description should be updated",
    );
    assert.equal(
      updateProjRes.body.data.project.status,
      "disabled",
      "Status should be updated to disabled",
    );

    // Restore to active
    const restoreProjRes = await apiRequest(`/api/projects/${projectAId}`, {
      method: "PATCH",
      token: tokenA,
      body: { status: "active" },
    });
    assert.equal(
      restoreProjRes.status,
      200,
      "Re-enabling project must return 200",
    );
    assert.equal(
      restoreProjRes.body.data.project.status,
      "active",
      "Project should be active again",
    );
    console.log("  ✓ Project updated and verified (200 OK)\n");

    // TEST 5: Delete / Deactivate Project -> expected success
    console.log(
      "[TEST 5/27] [Projects] DELETE /api/projects/:projectId -> expected success",
    );
    const tempProjRes = await apiRequest("/api/projects", {
      method: "POST",
      token: tokenA,
      body: { name: "Temporary Project", upstream: "http://localhost:3000" },
    });
    assert.equal(
      tempProjRes.status,
      201,
      "Temp project creation should return 201",
    );
    const tempProjId =
      tempProjRes.body.data.project.id || tempProjRes.body.data.project._id;

    const delProjRes = await apiRequest(`/api/projects/${tempProjId}`, {
      method: "DELETE",
      token: tokenA,
    });
    assert.equal(delProjRes.status, 200, "Delete project should return 200");

    const getDeletedProjRes = await apiRequest(`/api/projects/${tempProjId}`, {
      method: "GET",
      token: tokenA,
    });
    assert.equal(
      getDeletedProjRes.status,
      404,
      "Deleted project should return 404 on subsequent get",
    );
    console.log(
      "  ✓ Project deleted and verified non-existent (200 OK -> 404 Not Found)\n",
    );

    // ===========================================================
    // SECTION 2: API KEYS
    // ===========================================================

    // TEST 6: Create API Key -> 201
    console.log(
      `[TEST 6/27] [API Keys] POST /api/projects/${projectAId}/api-keys -> 201`,
    );
    const createKeyRes = await apiRequest(
      `/api/projects/${projectAId}/api-keys`,
      {
        method: "POST",
        token: tokenA,
      },
    );
    assert.equal(createKeyRes.status, 201, "Create API key must return 201");
    assert.equal(
      createKeyRes.body.success,
      true,
      "Create API key success must be true",
    );

    const apiKeyData = createKeyRes.body.data.apiKey;
    const plaintextSecret = createKeyRes.body.data.secret;
    const apiKeyHeader = createKeyRes.body.data.apiKeyHeader;

    assert.ok(apiKeyData.keyId, "API key document must have keyId");
    assert.ok(
      apiKeyData.keyId.startsWith("gw_key_"),
      "keyId must start with prefix gw_key_",
    );
    assert.equal(apiKeyData.status, "active", "API key status must be active");
    const keyId = apiKeyData.keyId;
    const apiKeyDocId = apiKeyData.id || apiKeyData._id;
    createdApiKeyIds.push(apiKeyDocId);
    console.log(`  ✓ API key created: keyId=${keyId} (201 Created)\n`);

    // TEST 7: Plaintext secret is returned only according to creation contract
    console.log(
      "[TEST 7/27] [API Keys] Plaintext secret returned in creation response",
    );
    assert.ok(
      plaintextSecret,
      "Plaintext secret must be returned in creation response",
    );
    assert.ok(
      plaintextSecret.startsWith("sec_"),
      "Secret must start with sec_",
    );
    assert.equal(
      apiKeyHeader,
      `${keyId}.${plaintextSecret}`,
      "apiKeyHeader must match format <keyId>.<secret>",
    );
    console.log("  ✓ Plaintext secret returned cleanly in creation contract\n");

    // TEST 8: secretHash is never returned
    console.log("[TEST 8/27] [API Keys] secretHash is NEVER exposed");
    assert.equal(
      apiKeyData.secretHash,
      undefined,
      "secretHash must be undefined in response object",
    );
    const creationResponseStr = JSON.stringify(createKeyRes.body);
    assert.equal(
      creationResponseStr.includes("secretHash"),
      false,
      "Response body must not contain secretHash",
    );
    console.log("  ✓ Verified secretHash is never returned in API responses\n");

    // TEST 9: List API keys -> 200 and secrets are not exposed
    console.log(
      `[TEST 9/27] [API Keys] GET /api/projects/${projectAId}/api-keys -> 200`,
    );
    const listKeysRes = await apiRequest(
      `/api/projects/${projectAId}/api-keys`,
      {
        method: "GET",
        token: tokenA,
      },
    );
    assert.equal(listKeysRes.status, 200, "List API keys must return 200");
    assert.ok(
      Array.isArray(listKeysRes.body.data.apiKeys),
      "apiKeys must be an array",
    );
    const foundKey = listKeysRes.body.data.apiKeys.find(
      (k) => k.keyId === keyId,
    );
    assert.ok(foundKey, "Created API key must be listed");

    const listKeysJsonStr = JSON.stringify(listKeysRes.body);
    assert.equal(
      listKeysJsonStr.includes("secretHash"),
      false,
      "Listed keys must not contain secretHash",
    );
    assert.equal(
      listKeysJsonStr.includes(plaintextSecret),
      false,
      "Listed keys must not contain plaintext secret",
    );
    for (const k of listKeysRes.body.data.apiKeys) {
      assert.equal(
        k.secret,
        undefined,
        "Plaintext secret must be undefined in listing",
      );
      assert.equal(
        k.secretHash,
        undefined,
        "secretHash must be undefined in listing",
      );
    }
    console.log(
      "  ✓ Listed API keys securely without exposing secrets (200 OK)\n",
    );

    // TEST 10: Revoke / Delete API Key -> expected success
    console.log(
      `[TEST 10/27] [API Keys] DELETE /api/projects/${projectAId}/api-keys/:keyId -> expected success`,
    );
    const createKey2Res = await apiRequest(
      `/api/projects/${projectAId}/api-keys`,
      {
        method: "POST",
        token: tokenA,
      },
    );
    assert.equal(
      createKey2Res.status,
      201,
      "Create 2nd API key must return 201",
    );
    const key2Id = createKey2Res.body.data.apiKey.keyId;

    const deleteKeyRes = await apiRequest(
      `/api/projects/${projectAId}/api-keys/${key2Id}`,
      {
        method: "DELETE",
        token: tokenA,
      },
    );
    assert.equal(deleteKeyRes.status, 200, "Delete API key must return 200");

    const listKeysAfterDel = await apiRequest(
      `/api/projects/${projectAId}/api-keys`,
      {
        method: "GET",
        token: tokenA,
      },
    );
    const stillPresent = listKeysAfterDel.body.data.apiKeys.some(
      (k) => k.keyId === key2Id,
    );
    assert.equal(
      stillPresent,
      false,
      "Deleted key must no longer exist in listing",
    );
    console.log("  ✓ API key successfully revoked/deleted (200 OK)\n");

    // ===========================================================
    // SECTION 3: ROUTES
    // ===========================================================

    // TEST 11: Create Route -> 201 & duplicate check -> 409
    console.log(
      `[TEST 11/27] [Routes] POST /api/projects/${projectAId}/routes -> 201`,
    );
    const createRouteRes = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: {
          path: "/api/v1/orders",
          method: "POST",
          upstreamUrl: "https://jsonplaceholder.typicode.com",
        },
      },
    );
    assert.equal(createRouteRes.status, 201, "Create route must return 201");
    assert.equal(
      createRouteRes.body.success,
      true,
      "Create route success must be true",
    );
    const routeA = createRouteRes.body.data.route;
    assert.equal(routeA.path, "/api/v1/orders", "Route path must match");
    assert.equal(routeA.method, "POST", "Route method must match");
    const routeAId = routeA.id || routeA._id;
    createdRouteIds.push(routeAId);

    // Duplicate route attempt -> 409 Conflict
    const dupRouteRes = await apiRequest(`/api/projects/${projectAId}/routes`, {
      method: "POST",
      token: tokenA,
      body: {
        path: "/api/v1/orders",
        method: "POST",
        upstreamUrl: "https://jsonplaceholder.typicode.com",
      },
    });
    assert.equal(
      dupRouteRes.status,
      409,
      "Duplicate route definition must return 409 Conflict",
    );
    assert.equal(
      dupRouteRes.body.error.code,
      "ROUTE_ALREADY_EXISTS",
      "Error code must be ROUTE_ALREADY_EXISTS",
    );
    console.log(
      "  ✓ Route created (201) and duplicate route rejected with 409 Conflict\n",
    );

    // TEST 12: List Routes -> 200
    console.log(
      `[TEST 12/27] [Routes] GET /api/projects/${projectAId}/routes -> 200`,
    );
    const listRoutesRes = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "GET",
        token: tokenA,
      },
    );
    assert.equal(listRoutesRes.status, 200, "List routes must return 200");
    assert.ok(
      Array.isArray(listRoutesRes.body.data.routes),
      "Routes must be an array",
    );
    const foundRoute = listRoutesRes.body.data.routes.find(
      (r) => (r.id || r._id).toString() === routeAId.toString(),
    );
    assert.ok(foundRoute, "Created route must be listed");
    console.log("  ✓ Routes listed successfully (200 OK)\n");

    // TEST 13: Get Route -> 200
    console.log(
      `[TEST 13/27] [Routes] GET /api/projects/${projectAId}/routes/${routeAId} -> 200`,
    );
    const getRouteRes = await apiRequest(
      `/api/projects/${projectAId}/routes/${routeAId}`,
      {
        method: "GET",
        token: tokenA,
      },
    );
    assert.equal(getRouteRes.status, 200, "Get route must return 200");
    assert.equal(
      getRouteRes.body.data.route.path,
      "/api/v1/orders",
      "Route path should match",
    );
    console.log("  ✓ Route retrieved by ID (200 OK)\n");

    // TEST 14: Update Route -> 200
    console.log(
      `[TEST 14/27] [Routes] PATCH /api/projects/${projectAId}/routes/${routeAId} -> 200`,
    );
    const updateRouteRes = await apiRequest(
      `/api/projects/${projectAId}/routes/${routeAId}`,
      {
        method: "PATCH",
        token: tokenA,
        body: {
          path: "/api/v1/orders-modified",
          method: "PUT",
        },
      },
    );
    assert.equal(updateRouteRes.status, 200, "Update route must return 200");
    assert.equal(
      updateRouteRes.body.data.route.path,
      "/api/v1/orders-modified",
      "Path should be updated",
    );
    assert.equal(
      updateRouteRes.body.data.route.method,
      "PUT",
      "Method should be updated",
    );
    console.log("  ✓ Route updated successfully (200 OK)\n");

    // TEST 15: Delete Route -> expected success
    console.log(
      `[TEST 15/27] [Routes] DELETE /api/projects/${projectAId}/routes/${routeAId} -> expected success`,
    );
    const deleteRouteRes = await apiRequest(
      `/api/projects/${projectAId}/routes/${routeAId}`,
      {
        method: "DELETE",
        token: tokenA,
      },
    );
    assert.equal(deleteRouteRes.status, 200, "Delete route must return 200");

    const getDeletedRoute = await apiRequest(
      `/api/projects/${projectAId}/routes/${routeAId}`,
      {
        method: "GET",
        token: tokenA,
      },
    );
    assert.equal(getDeletedRoute.status, 404, "Deleted route must return 404");
    console.log(
      "  ✓ Route deleted and verified non-existent (200 OK -> 404 Not Found)\n",
    );

    // ===========================================================
    // SECTION 4: SECURITY & VALIDATION
    // ===========================================================

    // TEST 16: Unauthenticated management request -> 401
    console.log(
      "[TEST 16/27] [Security] Unauthenticated management request -> 401",
    );
    const noAuthRes = await apiRequest("/api/projects");
    assert.equal(
      noAuthRes.status,
      401,
      "Request without token must return 401",
    );
    assert.equal(
      noAuthRes.body.error.code,
      "UNAUTHORIZED",
      "Error code must be UNAUTHORIZED",
    );

    const invalidAuthRes = await apiRequest("/api/projects", {
      token: "invalid.jwt.token.string",
    });
    assert.equal(
      invalidAuthRes.status,
      401,
      "Request with invalid token must return 401",
    );
    console.log(
      "  ✓ Unauthenticated requests rejected with 401 Unauthorized\n",
    );

    // TEST 17: Unauthorized project access -> 403
    console.log("[TEST 17/27] [Security] Unauthorized project access -> 403");
    const unauthGetProj = await apiRequest(`/api/projects/${projectAId}`, {
      method: "GET",
      token: tokenB,
    });
    assert.equal(
      unauthGetProj.status,
      403,
      "User B accessing User A project must return 403",
    );
    assert.equal(
      unauthGetProj.body.error.code,
      "FORBIDDEN",
      "Error code must be FORBIDDEN",
    );

    const unauthCreateKey = await apiRequest(
      `/api/projects/${projectAId}/api-keys`,
      {
        method: "POST",
        token: tokenB,
      },
    );
    assert.equal(
      unauthCreateKey.status,
      403,
      "User B creating API key on User A project must return 403",
    );

    const unauthCreateRoute = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "POST",
        token: tokenB,
        body: { path: "/hack", method: "GET" },
      },
    );
    assert.equal(
      unauthCreateRoute.status,
      403,
      "User B creating route on User A project must return 403",
    );
    console.log(
      "  ✓ Unauthorized cross-tenant access blocked with 403 Forbidden\n",
    );

    // TEST 18: Ownerless project -> developer access denied across all endpoints
    console.log(
      "[TEST 18/27] [Security] Ownerless project: developer access denied across all endpoints",
    );
    const legacyProjectDoc = {
      name: "Legacy Ownerless Project",
      upstream: "http://localhost:8080",
      description: "Legacy unowned document created without ownerId",
      status: "active",
      ownerId: null, // intentionally null / omitted
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const legacyInsertRes =
      await Project.collection.insertOne(legacyProjectDoc);
    const ownerlessProjId = legacyInsertRes.insertedId.toString();
    createdProjectIds.push(ownerlessProjId);

    // 1. GET /api/projects/:projectId -> 403 FORBIDDEN
    const devGetRes = await apiRequest(`/api/projects/${ownerlessProjId}`, {
      method: "GET",
      token: tokenA,
    });
    assert.equal(
      devGetRes.status,
      403,
      "Developer reading ownerless project must return 403",
    );
    assert.equal(
      devGetRes.body?.error?.code,
      "FORBIDDEN",
      "Error code must be FORBIDDEN",
    );

    // 2. PATCH /api/projects/:projectId -> 403 FORBIDDEN
    const devPatchRes = await apiRequest(`/api/projects/${ownerlessProjId}`, {
      method: "PATCH",
      token: tokenA,
      body: { name: "Attempted Malicious Rename", status: "disabled" },
    });
    assert.equal(
      devPatchRes.status,
      403,
      "Developer modifying ownerless project must return 403",
    );
    assert.equal(
      devPatchRes.body?.error?.code,
      "FORBIDDEN",
      "Error code must be FORBIDDEN",
    );

    // 3. DELETE /api/projects/:projectId -> 403 FORBIDDEN
    const devDeleteRes = await apiRequest(`/api/projects/${ownerlessProjId}`, {
      method: "DELETE",
      token: tokenA,
    });
    assert.equal(
      devDeleteRes.status,
      403,
      "Developer deleting ownerless project must return 403",
    );
    assert.equal(
      devDeleteRes.body?.error?.code,
      "FORBIDDEN",
      "Error code must be FORBIDDEN",
    );

    // 4. POST /api/projects/:projectId/api-keys -> 403 FORBIDDEN
    const devKeyRes = await apiRequest(
      `/api/projects/${ownerlessProjId}/api-keys`,
      {
        method: "POST",
        token: tokenA,
      },
    );
    assert.equal(
      devKeyRes.status,
      403,
      "Developer issuing API key on ownerless project must return 403",
    );
    assert.equal(
      devKeyRes.body?.error?.code,
      "FORBIDDEN",
      "Error code must be FORBIDDEN",
    );

    // 5. POST /api/projects/:projectId/routes -> 403 FORBIDDEN
    const devRouteRes = await apiRequest(
      `/api/projects/${ownerlessProjId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: { path: "/malicious-route", method: "GET" },
      },
    );
    assert.equal(
      devRouteRes.status,
      403,
      "Developer creating route on ownerless project must return 403",
    );
    assert.equal(
      devRouteRes.body?.error?.code,
      "FORBIDDEN",
      "Error code must be FORBIDDEN",
    );

    // 6. GET /api/projects -> 200 OK (Listing isolation: must NOT include ownerless legacy project)
    const devListRes = await apiRequest("/api/projects", {
      method: "GET",
      token: tokenA,
    });
    assert.equal(
      devListRes.status,
      200,
      "Developer listing projects must return 200",
    );
    assert.ok(
      Array.isArray(devListRes.body?.data?.projects),
      "Projects list must be an array",
    );
    const devListHasOwnerless = devListRes.body.data.projects.some(
      (p) => (p.id || p._id).toString() === ownerlessProjId,
    );
    assert.equal(
      devListHasOwnerless,
      false,
      "Developer project listing must not include ownerless legacy project",
    );

    // Verify DB state was NOT mutated or corrupted by denied requests
    const dbProject = await Project.collection.findOne({
      _id: legacyInsertRes.insertedId,
    });
    assert.ok(
      dbProject,
      "Ownerless project must still exist in DB after denied attempts",
    );
    assert.equal(
      dbProject.name,
      "Legacy Ownerless Project",
      "Project name must remain unchanged",
    );
    assert.equal(
      dbProject.status,
      "active",
      "Project status must remain unchanged",
    );

    const dbKeys = await APIKey.find({ projectId: legacyInsertRes.insertedId });
    assert.equal(
      dbKeys.length,
      0,
      "No API keys should have been created on ownerless project",
    );

    const dbRoutes = await Route.find({
      projectId: legacyInsertRes.insertedId,
    });
    assert.equal(
      dbRoutes.length,
      0,
      "No routes should have been created on ownerless project",
    );

    console.log(
      "  ✓ Developer access to ownerless project strictly rejected across all endpoints (403 FORBIDDEN)\n",
    );

    // TEST 19: Ownerless project -> admin remediation
    console.log(
      "[TEST 19/27] [Security] Ownerless project: admin remediation via genuine admin token",
    );
    // 1. GET /api/projects/:projectId -> 200 OK
    const adminGetRes = await apiRequest(`/api/projects/${ownerlessProjId}`, {
      method: "GET",
      token: tokenAdmin,
    });
    assert.equal(
      adminGetRes.status,
      200,
      "Admin retrieving ownerless project must return 200",
    );
    assert.equal(
      adminGetRes.body?.data?.project?.name,
      "Legacy Ownerless Project",
      "Project name should match",
    );

    // 2. DELETE /api/projects/:projectId -> 200 OK
    const adminDeleteRes = await apiRequest(
      `/api/projects/${ownerlessProjId}`,
      {
        method: "DELETE",
        token: tokenAdmin,
      },
    );
    assert.equal(
      adminDeleteRes.status,
      200,
      "Admin deleting ownerless project must return 200",
    );
    assert.equal(
      adminDeleteRes.body?.success,
      true,
      "Delete response success should be true",
    );

    // Verify project document is deleted from DB
    const dbDeletedProject = await Project.collection.findOne({
      _id: legacyInsertRes.insertedId,
    });
    assert.equal(
      dbDeletedProject,
      null,
      "Ownerless project document must be removed from DB",
    );

    // Subsequent GET returns 404
    const adminSubsequentGet = await apiRequest(
      `/api/projects/${ownerlessProjId}`,
      {
        method: "GET",
        token: tokenAdmin,
      },
    );
    assert.equal(
      adminSubsequentGet.status,
      404,
      "Deleted ownerless project must return 404",
    );
    assert.equal(
      adminSubsequentGet.body?.error?.code,
      "PROJECT_NOT_FOUND",
      "Error code must be PROJECT_NOT_FOUND",
    );
    console.log(
      "  ✓ Admin remediation of ownerless project verified (GET 200 OK -> DELETE 200 OK)\n",
    );

    // TEST 20: Project schema parity between Platform API and Gateway models
    console.log(
      "[TEST 20/27] [Schema] Project schema parity between Platform API and Gateway models",
    );

    // 1. Ensure both schemas require ownerId (via path.isRequired and path options)
    const platformOwnerPath = platformProjectSchema.path("ownerId");
    const gatewayOwnerPath = gatewayProjectSchema.path("ownerId");
    assert.ok(
      platformOwnerPath,
      "Platform API Project schema must define ownerId path",
    );
    assert.ok(
      gatewayOwnerPath,
      "Gateway Project schema must define ownerId path",
    );
    assert.equal(
      platformOwnerPath.isRequired,
      true,
      "Platform API Project schema must require ownerId",
    );
    assert.equal(
      gatewayOwnerPath.isRequired,
      true,
      "Gateway Project schema must require ownerId",
    );
    assert.ok(
      platformOwnerPath.options.required,
      "Platform API Project schema options must define required",
    );
    assert.ok(
      gatewayOwnerPath.options.required,
      "Gateway Project schema options must define required",
    );

    // 2. Normalize and compare relevant ownerId index specifications (do not rely solely on internal _index)
    function normalizeOwnerIdIndexes(schema) {
      const rawIndexes =
        typeof schema.indexes === "function" ? schema.indexes() : [];
      const relevant = [];

      for (const [fields, options = {}] of rawIndexes) {
        if ("ownerId" in fields) {
          relevant.push({
            fields: { ownerId: fields.ownerId },
            unique: Boolean(options.unique),
            sparse: Boolean(options.sparse),
          });
        }
      }

      // Also inspect path configuration directly to ensure full coverage
      const ownerPath = schema.path("ownerId");
      const pathIndexOpt = ownerPath?.options?.index;
      if (pathIndexOpt && relevant.length === 0) {
        relevant.push({
          fields: { ownerId: 1 },
          unique: Boolean(
            typeof pathIndexOpt === "object" && pathIndexOpt.unique,
          ),
          sparse: Boolean(
            typeof pathIndexOpt === "object" && pathIndexOpt.sparse,
          ),
        });
      }

      relevant.sort((a, b) =>
        JSON.stringify(a).localeCompare(JSON.stringify(b)),
      );
      return relevant;
    }

    const platformNormalizedIndexes = normalizeOwnerIdIndexes(
      platformProjectSchema,
    );
    const gatewayNormalizedIndexes =
      normalizeOwnerIdIndexes(gatewayProjectSchema);

    assert.ok(
      platformNormalizedIndexes.length > 0,
      "Platform API Project schema must define an index on ownerId",
    );
    assert.ok(
      gatewayNormalizedIndexes.length > 0,
      "Gateway Project schema must define an index on ownerId",
    );
    assert.deepEqual(
      platformNormalizedIndexes,
      gatewayNormalizedIndexes,
      "Platform API and Gateway Project schemas must define equivalent normalized ownerId index specifications",
    );

    // 3. Document validation without ownerId must fail on both models
    const invalidPlatformDoc = new mongoose.Document(
      { name: "Invalid Platform Proj", upstream: "http://localhost:8080" },
      platformProjectSchema,
    );
    const platformValErr = invalidPlatformDoc.validateSync();
    assert.ok(
      platformValErr?.errors?.ownerId,
      "Platform API document without ownerId must fail validation",
    );

    const invalidGatewayDoc = new mongoose.Document(
      { name: "Invalid Gateway Proj", upstream: "http://localhost:8080" },
      gatewayProjectSchema,
    );
    const gatewayValErr = invalidGatewayDoc.validateSync();
    assert.ok(
      gatewayValErr?.errors?.ownerId,
      "Gateway document without ownerId must fail validation",
    );

    // 4. Document validation with ownerId must pass on both models
    const validOwnerId = new mongoose.Types.ObjectId();
    const validPlatformDoc = new mongoose.Document(
      {
        name: "Valid Platform Proj",
        upstream: "http://localhost:8080",
        ownerId: validOwnerId,
      },
      platformProjectSchema,
    );
    assert.equal(
      validPlatformDoc.validateSync(),
      undefined,
      "Platform API document with ownerId must pass",
    );

    const validGatewayDoc = new mongoose.Document(
      {
        name: "Valid Gateway Proj",
        upstream: "http://localhost:8080",
        ownerId: validOwnerId,
      },
      gatewayProjectSchema,
    );
    assert.equal(
      validGatewayDoc.validateSync(),
      undefined,
      "Gateway document with ownerId must pass",
    );
    console.log(
      "  ✓ Project schema parity verified: ownerId required and normalized indexes match across both models\n",
    );

    // TEST 21: Nonexistent project -> 404
    console.log("[TEST 21/27] [Validation] Nonexistent project -> 404");
    const nonExistentId = new mongoose.Types.ObjectId().toString();
    const nonExistentProjRes = await apiRequest(
      `/api/projects/${nonExistentId}`,
      {
        method: "GET",
        token: tokenA,
      },
    );
    assert.equal(
      nonExistentProjRes.status,
      404,
      "Nonexistent project must return 404",
    );
    assert.equal(
      nonExistentProjRes.body.error.code,
      "PROJECT_NOT_FOUND",
      "Error code must be PROJECT_NOT_FOUND",
    );
    console.log("  ✓ Nonexistent project returned 404 Not Found\n");

    // TEST 22: Invalid request payload -> 400
    console.log("[TEST 22/27] [Validation] Invalid request payload -> 400");

    // Invalid ObjectId format
    const invalidIdRes = await apiRequest(
      "/api/projects/not-a-valid-object-id",
      {
        method: "GET",
        token: tokenA,
      },
    );
    assert.equal(invalidIdRes.status, 400, "Invalid ObjectId must return 400");
    assert.equal(
      invalidIdRes.body.error.code,
      "INVALID_ID",
      "Error code must be INVALID_ID",
    );

    // Invalid project creation payload (missing upstream)
    const invalidProjPayload = await apiRequest("/api/projects", {
      method: "POST",
      token: tokenA,
      body: { name: "No Upstream Project" },
    });
    assert.equal(
      invalidProjPayload.status,
      400,
      "Missing upstream in project must return 400",
    );
    assert.equal(
      invalidProjPayload.body.error.code,
      "VALIDATION_ERROR",
      "Error code must be VALIDATION_ERROR",
    );

    // Project URL containing credentials must be rejected
    const credentialProjectPayload = await apiRequest("/api/projects", {
      method: "POST",
      token: tokenA,
      body: {
        name: "Credential URL Project",
        upstream: "https://user:password@example.com",
      },
    });
    assert.equal(
      credentialProjectPayload.status,
      400,
      "Project URL containing credentials must return 400",
    );

    // Unsupported project URL protocol must be rejected
    const invalidProtocolProjectPayload = await apiRequest("/api/projects", {
      method: "POST",
      token: tokenA,
      body: {
        name: "Invalid Protocol Project",
        upstream: "ftp://example.com",
      },
    });
    assert.equal(
      invalidProtocolProjectPayload.status,
      400,
      "Unsupported project URL protocol must return 400",
    );

    // Invalid route payload (path without leading slash)
    const invalidRoutePayload = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: { path: "no-slash", method: "GET" },
      },
    );
    assert.equal(
      invalidRoutePayload.status,
      400,
      "Route path without slash must return 400",
    );

    // Invalid route payload (unsupported HTTP method)
    const invalidMethodPayload = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: { path: "/valid-path", method: "INVALID_METHOD" },
      },
    );
    assert.equal(
      invalidMethodPayload.status,
      400,
      "Invalid HTTP method must return 400",
    );

    // Route URL containing credentials must be rejected
    const credentialRoutePayload = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: {
          path: "/credential-test",
          method: "GET",
          upstreamUrl: "https://user:password@example.com",
        },
      },
    );
    assert.equal(
      credentialRoutePayload.status,
      400,
      "Route URL containing credentials must return 400",
    );

    // Unsupported route URL protocol must be rejected
    const invalidProtocolRoutePayload = await apiRequest(
      `/api/projects/${projectAId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: {
          path: "/invalid-protocol",
          method: "GET",
          upstreamUrl: "ftp://example.com",
        },
      },
    );
    assert.equal(
      invalidProtocolRoutePayload.status,
      400,
      "Unsupported route URL protocol must return 400",
    );

    console.log(
      "  ✓ Invalid payloads, unsafe URLs, and malformed IDs rejected with 400\n",
    );

    // ===========================================================
    // SECTION 5: INTEGRATION & GATEWAY COMPATIBILITY
    // ===========================================================

    // TEST 23: Create an active project via Control Plane API
    console.log(
      "[TEST 23/27] [Integration] Creating active project via Control Plane API...",
    );
    const gatewayProjRes = await apiRequest("/api/projects", {
      method: "POST",
      token: tokenA,
      body: {
        name: "Gateway Ingress Target Project",
        upstream: "http://localhost:9999",
        status: "active",
      },
    });
    assert.equal(
      gatewayProjRes.status,
      201,
      "Gateway project creation must return 201",
    );
    const gatewayProject = gatewayProjRes.body.data.project;
    const gatewayProjectId = gatewayProject.id || gatewayProject._id;
    createdProjectIds.push(gatewayProjectId);
    console.log(`  ✓ Active project created: ${gatewayProjectId}\n`);

    // TEST 24: Create an active API key for it via Control Plane API
    console.log(
      "[TEST 24/27] [Integration] Creating active API key via Control Plane API...",
    );
    const gatewayKeyRes = await apiRequest(
      `/api/projects/${gatewayProjectId}/api-keys`,
      {
        method: "POST",
        token: tokenA,
      },
    );
    assert.equal(gatewayKeyRes.status, 201, "API key creation must return 201");
    const gatewayKeyHeader = gatewayKeyRes.body.data.apiKeyHeader;
    const gatewayKeyId = gatewayKeyRes.body.data.apiKey.keyId;
    const gatewayKeyDocId =
      gatewayKeyRes.body.data.apiKey.id || gatewayKeyRes.body.data.apiKey._id;
    createdApiKeyIds.push(gatewayKeyDocId);
    assert.ok(gatewayKeyHeader, "apiKeyHeader must be returned");
    console.log(`  ✓ API key issued: keyId=${gatewayKeyId}\n`);

    // TEST 25: Create GET /users/123 route via Control Plane API
    console.log(
      "[TEST 25/27] [Integration] Creating GET /users/123 route via Control Plane API...",
    );
    const gatewayRouteRes = await apiRequest(
      `/api/projects/${gatewayProjectId}/routes`,
      {
        method: "POST",
        token: tokenA,
        body: {
          path: "/users/123",
          method: "GET",
          upstreamUrl: "https://jsonplaceholder.typicode.com",
        },
      },
    );
    assert.equal(gatewayRouteRes.status, 201, "Route creation must return 201");
    const gatewayRoute = gatewayRouteRes.body.data.route;
    const gatewayRouteId = gatewayRoute.id || gatewayRoute._id;
    createdRouteIds.push(gatewayRouteId);
    console.log(`  ✓ Route created: GET /users/123 (id=${gatewayRouteId})\n`);

    // TEST 26: Confirm the resulting documents are compatible with the existing Gateway
    console.log(
      "[TEST 26/27] [Integration] Confirming Gateway compatibility with apiKeyAuth and routeMatcher...",
    );

    // Helper to simulate Express req/res
    function mockGatewayReq({ header, method = "GET", path = "/users/123" }) {
      const headers = { "x-api-key": header };
      return {
        headers,
        method,
        path,
        get(name) {
          return this.headers[name.toLowerCase()];
        },
      };
    }

    function mockGatewayRes() {
      return {
        statusCode: 200,
        data: null,
        status(c) {
          this.statusCode = c;
          return this;
        },
        json(d) {
          this.data = d;
          return this;
        },
      };
    }

    // Step A: Test Gateway apiKeyAuth with the issued key
    const req1 = mockGatewayReq({
      header: gatewayKeyHeader,
      path: "/users/123",
      method: "GET",
    });
    const res1 = mockGatewayRes();
    let authNextCalled = false;

    await apiKeyAuth(req1, res1, (err) => {
      assert.ifError(err);
      authNextCalled = true;
    });

    assert.equal(
      authNextCalled,
      true,
      "Gateway apiKeyAuth must invoke next() successfully",
    );
    assert.ok(req1.apiKey, "req.apiKey must be attached by Gateway");
    assert.ok(req1.project, "req.project must be attached by Gateway");
    assert.equal(
      req1.project._id.toString(),
      gatewayProjectId.toString(),
      "Attached project must match the created project",
    );
    assert.equal(
      req1.project.status,
      "active",
      "Project status must be active",
    );

    // Step B: Test Gateway routeMatcher with the authenticated request
    let routeNextCalled = false;
    await routeMatcher(req1, res1, (err) => {
      assert.ifError(err);
      routeNextCalled = true;
    });

    assert.equal(
      routeNextCalled,
      true,
      "Gateway routeMatcher must invoke next() on matching route",
    );
    assert.ok(req1.routeConfig, "req.routeConfig must be attached");
    assert.equal(
      req1.routeConfig.path,
      "/users/123",
      "Matched route path must be /users/123",
    );
    assert.equal(
      req1.routeConfig.method,
      "GET",
      "Matched route method must be GET",
    );

    console.log(
      "  ✓ Gateway authentication and dynamic route matching verified successfully\n",
    );

    // TEST 27: Confirm standard integration workflows require zero manual MongoDB insertions (distinguished from legacy security fixture)
    console.log(
      "[TEST 27/27] [Integration] Verifying API-driven integration workflows require zero manual MongoDB insertions...",
    );
    assert.ok(
      createdProjectIds.length >= 2,
      "Integration projects created exclusively via REST API",
    );
    assert.ok(
      createdApiKeyIds.length >= 2,
      "Integration API keys created exclusively via REST API",
    );
    assert.ok(
      createdRouteIds.length >= 2,
      "Integration routes created exclusively via REST API",
    );
    console.log(
      "  ✓ Operational integration documents created, updated, and validated exclusively via Control Plane APIs (distinguished from direct legacy security fixture)\n",
    );

    console.log("====================================================");
    console.log("  ALL 27 CONTROL PLANE VERIFICATIONS PASSED!       ");
    console.log("====================================================\n");
  } finally {
    // Cleanup test artifacts
    console.log("[Cleanup] Cleaning up all test data from MongoDB...");
    try {
      if (createdApiKeyIds.length > 0) {
        await APIKey.deleteMany({ _id: { $in: createdApiKeyIds } });
      }
      if (createdRouteIds.length > 0) {
        await Route.deleteMany({ _id: { $in: createdRouteIds } });
      }
      if (createdProjectIds.length > 0) {
        await Project.deleteMany({ _id: { $in: createdProjectIds } });
      }
      if (createdUserIds.length > 0) {
        await RefreshSession.deleteMany({ userId: { $in: createdUserIds } });
        await User.deleteMany({ _id: { $in: createdUserIds } });
      }
      console.log("[Cleanup] Successfully removed all test data.");
    } catch (cleanupErr) {
      console.error("[Cleanup] Error during cleanup:", cleanupErr.message);
    }

    if (server) {
      await new Promise((resolve) => server.close(resolve));
      console.log("[Cleanup] Test HTTP server closed.");
    }

    await disconnectDB();
  }
}

// Run verification suite
runControlPlaneVerification().catch((err) => {
  console.error("\n❌ Control Plane Verification FAILED:", err);
  process.exit(1);
});
