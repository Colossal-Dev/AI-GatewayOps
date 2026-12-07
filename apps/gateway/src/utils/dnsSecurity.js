import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isPublicIpAddress } from "./ipAddressSecurity.js";

const DNS_LOOKUP_TIMEOUT_MS = 5000;

/**
 * Resolve a hostname and validate every returned IP address.
 *
 * lookupFunction is injectable so we can test DNS behavior
 * without depending on external internet DNS.
 */
export async function resolveAndValidateHostname(
  hostname,
  lookupFunction = lookup,
) {
  if (typeof hostname !== "string" || hostname.trim() === "") {
    throw new Error("A valid hostname is required");
  }

  const normalizedHostname = hostname.trim();

  // If the input is already an IP address, validate it directly.
  if (isIP(normalizedHostname)) {
    if (!isPublicIpAddress(normalizedHostname)) {
      throw new Error("Upstream IP address is not allowed");
    }

    return [normalizedHostname];
  }

  let addresses;
  let timeoutId;

  try {
    const lookupPromise = Promise.resolve().then(() =>
      lookupFunction(normalizedHostname, {
        all: true,
        verbatim: true,
      }),
    );

    const timeoutPromise = new Promise((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("DNS_LOOKUP_TIMEOUT"));
      }, DNS_LOOKUP_TIMEOUT_MS);
    });

    addresses = await Promise.race([lookupPromise, timeoutPromise]);
  } catch (error) {
    if (error.message === "DNS_LOOKUP_TIMEOUT") {
      throw new Error("Upstream hostname resolution timed out");
    }

    throw new Error("Unable to resolve upstream hostname");
  } finally {
    clearTimeout(timeoutId);
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new Error("Hostname did not resolve to any IP address");
  }

  // Reject the entire hostname if even one DNS record is invalid.
  for (const result of addresses) {
    if (
      !result ||
      typeof result.address !== "string" ||
      !isPublicIpAddress(result.address) ||
      result.family !== isIP(result.address)
    ) {
      throw new Error("Hostname resolves to a prohibited IP address");
    }
  }

  return addresses.map((result) => result.address);
}
