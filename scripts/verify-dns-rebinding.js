import assert from "node:assert/strict";
import { resolveAndValidateHostname } from "../apps/gateway/src/utils/dnsSecurity.js";
import { createPinnedLookup } from "../apps/gateway/src/utils/secureFetch.js";

async function runTests() {
  console.log("=== DNS Rebinding Verification ===\n");

  let dnsCalls = 0;

  // Simulate DNS returning a public IP initially,
  // then a private IP if queried again.
  const changingLookup = async () => {
    dnsCalls++;

    if (dnsCalls === 1) {
      return [{ address: "8.8.8.8", family: 4 }];
    }

    return [{ address: "127.0.0.1", family: 4 }];
  };

  // Step 1: Resolve and validate the hostname.
  const validatedAddresses = await resolveAndValidateHostname(
    "safe.example",
    changingLookup,
  );

  assert.deepEqual(validatedAddresses, ["8.8.8.8"]);
  assert.equal(dnsCalls, 1);

  // Step 2: Create the pinned lookup using validated addresses.
  const pinnedLookup = createPinnedLookup("safe.example", validatedAddresses);

  // Step 3: Simulate the connection lookup.
  const result = await new Promise((resolve, reject) => {
    pinnedLookup("safe.example", {}, (error, address, family) => {
      if (error) reject(error);
      else resolve({ address, family });
    });
  });

  assert.deepEqual(result, {
    address: "8.8.8.8",
    family: 4,
  });

  // DNS must not have been queried again.
  assert.equal(dnsCalls, 1);

  console.log("PASS: Initial public DNS address validated");
  console.log("PASS: Connection uses the pinned public IP");
  console.log("PASS: Changed DNS response was never consulted");
  console.log("\n=== All DNS Rebinding Tests Passed ===");
}

runTests().catch((error) => {
  console.error("Verification failed:", error);
  process.exit(1);
});
