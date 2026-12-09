import { Agent, fetch } from "undici";
import { isIP } from "node:net";
import { resolveAndValidateHostname } from "./dnsSecurity.js";
import { lookup } from "node:dns/promises";

/**
 * Create a DNS lookup function that only returns
 * previously validated IP addresses for the expected hostname.
 */
export function createPinnedLookup(expectedHostname, addresses) {
  return (hostname, options, callback) => {
    // Reject requests for an unexpected hostname.
    if (hostname.toLowerCase() !== expectedHostname.toLowerCase()) {
      callback(new Error("Unexpected hostname requested"));
      return;
    }

    const family = typeof options === "number" ? options : options?.family || 0;

    const all = typeof options === "object" && options?.all === true;

    const matchingAddresses = addresses.filter((address) => {
      const addressFamily = isIP(address);

      return family === 0 || family === addressFamily;
    });

    if (matchingAddresses.length === 0) {
      callback(new Error("No validated IP address available"));
      return;
    }

    if (all) {
      callback(
        null,
        matchingAddresses.map((address) => ({
          address,
          family: isIP(address),
        })),
      );
      return;
    }

    const selectedAddress = matchingAddresses[0];

    callback(null, selectedAddress, isIP(selectedAddress));
  };
}

// Upstream timeout configuration.
const UPSTREAM_HEADERS_TIMEOUT_MS = 10_000;
const UPSTREAM_BODY_TIMEOUT_MS = 15_000;
const UPSTREAM_TOTAL_TIMEOUT_MS = 30_000;

/**
 * Create an Undici dispatcher using previously validated IP addresses.
 *
 * Optional timeout overrides are provided for testing.
 * Production uses the default timeout values.
 *
 * The caller must provide validated addresses.
 */
export function createUpstreamDispatcher(
  hostname,
  validatedAddresses,
  {
    headersTimeoutMs = UPSTREAM_HEADERS_TIMEOUT_MS,
    bodyTimeoutMs = UPSTREAM_BODY_TIMEOUT_MS,
  } = {},
) {
  if (
    !Number.isSafeInteger(headersTimeoutMs) ||
    headersTimeoutMs <= 0 ||
    !Number.isSafeInteger(bodyTimeoutMs) ||
    bodyTimeoutMs <= 0
  ) {
    throw new Error("Upstream dispatcher timeouts must be positive integers");
  }

  return new Agent({
    headersTimeout: headersTimeoutMs,
    bodyTimeout: bodyTimeoutMs,
    connect: {
      lookup: createPinnedLookup(hostname, validatedAddresses),
    },
  });
}

/**
 * Make an HTTP request using only validated DNS addresses.
 *
 * The caller must consume the response body and then
 * close the returned dispatcher.
 */

export async function secureFetch(
  url,
  options = {},
  lookupFunction = lookup,
  testConfig = {},
) {
  const { totalTimeoutMs = UPSTREAM_TOTAL_TIMEOUT_MS, fetchFunction = fetch } =
    testConfig;

  if (!Number.isSafeInteger(totalTimeoutMs) || totalTimeoutMs <= 0) {
    throw new Error("Total timeout must be a positive integer");
  }

  if (typeof fetchFunction !== "function") {
    throw new Error("Fetch function must be a function");
  }

  const targetUrl = new URL(url);

  if (!["http:", "https:"].includes(targetUrl.protocol)) {
    throw new Error("Only HTTP and HTTPS upstream URLs are allowed");
  }

  if (targetUrl.username || targetUrl.password) {
    throw new Error("Upstream URLs cannot contain credentials");
  }

  // Start total timeout before DNS resolution.
  const totalTimeoutSignal = AbortSignal.timeout(totalTimeoutMs);

  const hostname = targetUrl.hostname.replace(/^\[|\]$/g, "");

  // Resolve and validate every DNS address before connecting.
  const validatedAddresses = await resolveAndValidateHostname(
    hostname,
    lookupFunction,
  );

  // Create dispatcher using only validated addresses.
  const dispatcher = createUpstreamDispatcher(hostname, validatedAddresses);

  try {
    const signals = [totalTimeoutSignal];

    if (options.signal) {
      signals.push(options.signal);
    }

    const signal =
      signals.length === 1 ? totalTimeoutSignal : AbortSignal.any(signals);

    const response = await fetchFunction(targetUrl, {
      ...options,
      signal,
      dispatcher,
      redirect: "manual",
    });

    return {
      response,
      close: () => dispatcher.close(),
    };
  } catch (error) {
    await dispatcher.destroy();
    throw error;
  }
}
