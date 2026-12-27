import { BlockList, isIPv4, isIPv6 } from "node:net";

// Private, local and reserved ranges, from the IANA special-purpose address registries.
const reservedV4 = new BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) reservedV4.addSubnet(address, prefix, "ipv4");

// Public IPv6 is all inside 2000::/3. Everything outside it is refused, including wrapped IPv4 addresses.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const reservedV6 = new BlockList();
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) {
  reservedV6.addSubnet(address, prefix, "ipv6");
}

export function isPublicAddress(address: string) {
  if (isIPv4(address)) return !reservedV4.check(address, "ipv4");
  if (isIPv6(address)) return globalV6.check(address, "ipv6") && !reservedV6.check(address, "ipv6");
  return false;
}
