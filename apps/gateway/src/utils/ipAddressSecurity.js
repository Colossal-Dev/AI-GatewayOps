import ipaddr from "ipaddr.js";

/**
 * Check whether an IP address is allowed as an upstream destination.
 *
 * Invalid, private, loopback, link-local, reserved, transition,
 * and IPv4-mapped IPv6 addresses are rejected.
 */
export function isPublicIpAddress(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return false;
  }

  let address;

  try {
    address = ipaddr.parse(value.trim());
  } catch {
    return false;
  }

  if (address.kind() === "ipv6") {
    // Conservatively reject IPv4-mapped IPv6 addresses.
    // This also avoids ambiguity in dotted IPv4-compatible notation.
    if (address.isIPv4MappedAddress()) {
      return false;
    }

    // Reject the IPv4-compatible IPv6 range (::/96).
    const isIpv4Compatible = address.parts
      .slice(0, 6)
      .every((part) => part === 0);

    if (isIpv4Compatible) {
      return false;
    }
  }

  // Only addresses classified as unicast are allowed.
  return address.range() === "unicast";
}
