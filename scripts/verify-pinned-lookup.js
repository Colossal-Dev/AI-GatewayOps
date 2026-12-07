import assert from "node:assert/strict";
import { createPinnedLookup } from "../apps/gateway/src/utils/secureFetch.js";

// Only these addresses are considered validated.
const lookup = createPinnedLookup("example.com", [
  "8.8.8.8",
  "2001:4860:4860::8888",
]);

// Test 1: Return a validated IPv4 address.
lookup("example.com", {}, (error, address, family) => {
  assert.equal(error, null);
  assert.equal(address, "8.8.8.8");
  assert.equal(family, 4);
});

// Test 2: Return all validated addresses.
lookup("example.com", { all: true }, (error, addresses) => {
  assert.equal(error, null);
  assert.deepEqual(addresses, [
    { address: "8.8.8.8", family: 4 },
    { address: "2001:4860:4860::8888", family: 6 },
  ]);
});

// Test 3: Return only IPv6 when family 6 is requested.
lookup("example.com", { family: 6 }, (error, address, family) => {
  assert.equal(error, null);
  assert.equal(address, "2001:4860:4860::8888");
  assert.equal(family, 6);
});

// Test 4: Reject a family for which no address exists.
lookup("example.com", { family: 5 }, (error) => {
  assert.ok(error);
  assert.match(error.message, /No validated IP address/);
});
// Test 5: Reject an unexpected hostname.
lookup("attacker.example", {}, (error) => {
  assert.ok(error);
  assert.match(error.message, /Unexpected hostname/);
});

console.log("All 5 DNS pinning tests passed.");
