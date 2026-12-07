import assert from "node:assert/strict";
import { createServer } from "node:http";
import { Agent, fetch } from "undici";
import { createPinnedLookup } from "../apps/gateway/src/utils/secureFetch.js";

const server = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/plain" });
  res.end("Pinned connection works");
});

let agent;

try {
  // Start a local server on an available port.
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });

  const { port } = server.address();

  // Test-only mapping: fake hostname -> local IP.
  const lookup = createPinnedLookup("gateway-test.invalid", ["127.0.0.1"]);

  // Give Undici our custom DNS lookup function.
  agent = new Agent({
    connect: {
      lookup,
    },
  });

  // Use a fake hostname rather than the IP in the URL.
  const response = await fetch(`http://gateway-test.invalid:${port}/pin-test`, {
    dispatcher: agent,
  });

  const body = await response.text();

  assert.equal(response.status, 200);
  assert.equal(body, "Pinned connection works");

  console.log("HTTP status:", response.status);
  console.log("Response:", body);
  console.log("Undici successfully used the pinned lookup.");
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
