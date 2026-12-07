import assert from "node:assert/strict";
import { secureFetch } from "../apps/gateway/src/utils/secureFetch.js";

// Test 1: Reject localhost.
await assert.rejects(
  () => secureFetch("http://127.0.0.1:3000"),
  /Upstream IP address is not allowed/,
);

// Test 2: Reject private IPv4.
await assert.rejects(
  () => secureFetch("http://192.168.1.1"),
  /Upstream IP address is not allowed/,
);

// Test 3: Reject cloud metadata IP.
await assert.rejects(
  () => secureFetch("http://169.254.169.254"),
  /Upstream IP address is not allowed/,
);

// Test 4: Reject unsupported protocols.
await assert.rejects(
  () => secureFetch("ftp://example.com"),
  /Only HTTP and HTTPS upstream URLs are allowed/,
);

// Test 5: Reject credentials in URLs.
await assert.rejects(
  () => secureFetch("http://user:password@example.com"),
  /Upstream URLs cannot contain credentials/,
);

console.log("All 5 secureFetch rejection tests passed.");
