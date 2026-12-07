import assert from "node:assert/strict";
import { resolveAndValidateHostname } from "../apps/gateway/src/utils/dnsSecurity.js";

async function runTests() {
  console.log("=== DNS Security Verification ===\n");

  // Test 1: Public DNS addresses
  {
    const fakeLookup = async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "2001:4860:4860::8888", family: 6 },
    ];

    const result = await resolveAndValidateHostname("safe.example", fakeLookup);

    assert.deepEqual(result, ["8.8.8.8", "2001:4860:4860::8888"]);

    console.log("PASS: Public DNS addresses accepted");
  }

  // Test 2: One private address in DNS response
  {
    const fakeLookup = async () => [
      { address: "8.8.8.8", family: 4 },
      { address: "192.168.1.1", family: 4 },
    ];

    await assert.rejects(
      resolveAndValidateHostname("unsafe.example", fakeLookup),
      /prohibited IP address/,
    );

    console.log("PASS: Mixed public/private DNS response rejected");
  }

  // Test 3: Localhost IP directly
  {
    await assert.rejects(
      resolveAndValidateHostname("127.0.0.1"),
      /not allowed/,
    );

    console.log("PASS: Loopback IP rejected");
  }

  // Test 4: DNS returns no addresses
  {
    const fakeLookup = async () => [];

    await assert.rejects(
      resolveAndValidateHostname("empty.example", fakeLookup),
      /did not resolve/,
    );

    console.log("PASS: Empty DNS response rejected");
  }

  // Test 5: DNS resolution fails
  {
    const fakeLookup = async () => {
      throw new Error("DNS failure");
    };

    await assert.rejects(
      resolveAndValidateHostname("missing.example", fakeLookup),
      /Unable to resolve/,
    );

    console.log("PASS: DNS failure handled");
  }

  // Test 6: Invalid hostname input
  {
    await assert.rejects(resolveAndValidateHostname(""), /valid hostname/);

    console.log("PASS: Empty hostname rejected");
  }

  console.log("\n=== All 6 DNS Security Tests Passed ===");
}

runTests().catch((error) => {
  console.error("Verification failed:", error);
  process.exit(1);
});
