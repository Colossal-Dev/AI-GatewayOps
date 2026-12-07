import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Agent, fetch } from "undici";
import { createPinnedLookup } from "../apps/gateway/src/utils/secureFetch.js";

const server = createServer((req, res) => {
  res.writeHead(302, {
    Location: "http://127.0.0.1:9999/private",
  });

  res.end("Redirect response");
});

let agent;

try {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address();

  // Test-only lookup. This deliberately tests Undici's
  // redirect behavior, not production IP validation.
  const lookup = createPinnedLookup("redirect-test.invalid", ["127.0.0.1"]);

  agent = new Agent({
    connect: { lookup },
  });

  const response = await fetch(
    `http://redirect-test.invalid:${port}/redirect`,
    {
      dispatcher: agent,
      redirect: "manual",
    },
  );

  try {
    assert.equal(response.status, 302);

    assert.equal(
      response.headers.get("location"),
      "http://127.0.0.1:9999/private",
    );

    await response.arrayBuffer();

    assert.equal(server.listening, true);

    console.log("PASS: Redirect response returned");
    console.log("PASS: Private destination was not followed");
    console.log("PASS: Original redirect status preserved");
  } finally {
    // Consume the response before closing the dispatcher.
    await agent.close();
    agent = null;
  }

  console.log("\n=== Redirect Security Tests Passed ===");
} finally {
  if (agent) {
    await agent.close();
  }

  if (server.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
}
