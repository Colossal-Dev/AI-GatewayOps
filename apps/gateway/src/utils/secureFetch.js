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

/**
 * Make an HTTP request using only validated DNS addresses.
 *
 * The caller must consume the response body and then
 * close the returned dispatcher.
 */
export async function secureFetch(url, options = {}, lookupFunction = lookup) {
  const targetUrl = new URL(url);

  if (!["http:", "https:"].includes(targetUrl.protocol)) {
    throw new Error("Only HTTP and HTTPS upstream URLs are allowed");
  }

  if (targetUrl.username || targetUrl.password) {
    throw new Error("Upstream URLs cannot contain credentials");
  }

  const hostname = targetUrl.hostname.replace(/^\[|\]$/g, "");

  const validatedAddresses = await resolveAndValidateHostname(
    hostname,
    lookupFunction,
  );

  const dispatcher = new Agent({
    connect: {
      lookup: createPinnedLookup(hostname, validatedAddresses),
    },
  });

  try {
    const response = await fetch(targetUrl, {
      ...options,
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
