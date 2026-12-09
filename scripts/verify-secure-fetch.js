import assert from "node:assert/strict";
import { createServer } from "node:http";
import { fetch } from "undici";
import {
  secureFetch,
  createUpstreamDispatcher,
} from "../apps/gateway/src/utils/secureFetch.js";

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

console.log("Tests 1-5: All SSRF rejection tests passed.");

// Test 6: Actual Undici header timeout.
{
  console.log("[Test 6] Actual Undici header timeout");

  const server = createServer((req, res) => {
    // Deliberately delay response headers.
    setTimeout(() => {
      if (!res.destroyed) {
        res.end("Late response");
      }
    }, 2000);
  });

  let dispatcher;

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    const port = address.port;

    // Test-only local address. Production still validates DNS
    // before creating its dispatcher.
    dispatcher = createUpstreamDispatcher("timeout.test", ["127.0.0.1"], {
      headersTimeoutMs: 1000,
      bodyTimeoutMs: 3000,
    });

    await assert.rejects(
      () =>
        fetch(`http://timeout.test:${port}`, {
          dispatcher,
        }),
      (error) => error.cause?.code === "UND_ERR_HEADERS_TIMEOUT",
    );

    console.log("  -> PASS: Headers timeout triggered after 1 second\n");
  } finally {
    if (dispatcher) {
      await dispatcher.destroy();
    }

    server.closeAllConnections();

    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

// Test 7: Actual Undici body inactivity timeout.
{
  console.log("[Test 7] Actual Undici body inactivity timeout");

  let delayedResponseTimer;

  const server = createServer((req, res) => {
    // Send headers and an initial chunk immediately.
    res.writeHead(200, {
      "content-type": "text/plain",
    });

    res.write("First chunk");

    // Deliberately stop sending data for 2 seconds.
    delayedResponseTimer = setTimeout(() => {
      if (!res.destroyed) {
        res.end("Late chunk");
      }
    }, 2000);
  });

  let dispatcher;

  try {
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    const port = address.port;

    dispatcher = createUpstreamDispatcher("timeout.test", ["127.0.0.1"], {
      headersTimeoutMs: 3000,
      bodyTimeoutMs: 1000,
    });

    const response = await fetch(`http://timeout.test:${port}`, { dispatcher });

    // Headers arrive successfully, but body consumption should time out.
    await assert.rejects(
      () => response.arrayBuffer(),
      (error) =>
        error.code === "UND_ERR_BODY_TIMEOUT" ||
        error.cause?.code === "UND_ERR_BODY_TIMEOUT",
    );

    console.log(
      "  -> PASS: Body inactivity timeout triggered after 1 second\n",
    );
  } finally {
    clearTimeout(delayedResponseTimer);

    if (dispatcher) {
      await dispatcher.destroy();
    }

    server.closeAllConnections();

    if (server.listening) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}
// Test 8: secureFetch total timeout.
// Test 8: Total timeout also aborts response body consumption.
{
  console.log("[Test 8] Total timeout during response body consumption");

  let receivedSignal;

  const mockFetch = async (url, options) => {
    receivedSignal = options.signal;

    // Simulate a response whose body keeps streaming.
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("Initial chunk"));

        options.signal.addEventListener(
          "abort",
          () => {
            controller.error(options.signal.reason);
          },
          { once: true },
        );

        if (options.signal.aborted) {
          controller.error(options.signal.reason);
        }
      },
    });

    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "text/plain",
      },
    });
  };

  const mockLookup = async () => [
    {
      address: "93.184.216.34",
      family: 4,
    },
  ];

  // Keep Node's event loop alive until the timeout fires.
  const keepAlive = setTimeout(() => {}, 1000);

  try {
    const { response } = await secureFetch(
      "http://timeout-test.example",
      {},
      mockLookup,
      {
        totalTimeoutMs: 100,
        fetchFunction: mockFetch,
      },
    );

    // Headers are already available. Body consumption should time out.
    await assert.rejects(
      () => response.arrayBuffer(),
      (error) => error.name === "TimeoutError",
    );

    assert(receivedSignal);
    assert.equal(receivedSignal.aborted, true);

    console.log(
      "  -> PASS: Total timeout interrupted response body consumption\n",
    );
  } finally {
    clearTimeout(keepAlive);
  }
}

console.log("=== All 8 secureFetch verification tests PASSED ===");
