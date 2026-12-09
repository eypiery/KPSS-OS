/**
 * @fileoverview Outbound IP policy for the External Integrations boundary (W11-I, WAVE11 §4; §SEC29/§SEC38).
 *
 * Decides whether an outbound connection to an address may be opened. Fail closed: anything that is not a
 * parseable, globally routable unicast address is blocked.
 *
 * IPv4 blocked ranges: 0.0.0.0/8, 10/8, 100.64/10 (CGNAT), 127/8, 169.254/16 (incl. the 169.254.169.254 metadata
 * endpoint), 172.16/12, 192.168/16, 198.18/15 (benchmarking), 224/4 (multicast), 240/4 (reserved, incl.
 * 255.255.255.255), plus the IANA special-purpose blocks 192.0.0/24, 192.0.2/24, 198.51.100/24, 203.0.113/24 and
 * 192.88.99/24.
 *
 * IPv6 blocked ranges: ::/96 (incl. `::` and `::1`, and the deprecated IPv4-compatible form), fc00::/7 (ULA, incl.
 * the AWS IMDS address fd00:ec2::254), fe80::/10, fec0::/10 (deprecated site-local), ff00::/8, 64:ff9b::/96 and
 * 64:ff9b:1::/48 (NAT64), 100::/64 (discard), 2001::/23 (IETF protocol assignments, incl. Teredo), 2001:db8::/32
 * (documentation) and 2002::/16 (6to4, which embeds an IPv4 address). IPv4-mapped ::ffff:0:0/96 is checked against
 * the IPv4 list.
 *
 * Host spellings: a host made only of digits, dots and hex/octal prefixes is treated as an IPv4 literal under the
 * legacy `inet_aton` rules (1–4 parts, decimal / octal `0…` / hex `0x…`), e.g. `2130706433`, `0177.0.0.1`,
 * `0x7f.1` → 127.0.0.1, and is never handed to DNS.
 */

import { isIP } from "node:net";

export type IpFamily = 4 | 6;

export interface IpVerdict {
  readonly allowed: boolean;
  /** Canonical address that was checked (dotted quad, or full lower-case IPv6). */
  readonly address: string;
  readonly family: IpFamily | null;
  /** The blocked range (CIDR) or a reason code when not allowed. */
  readonly reason?: string;
}

interface Cidr4 {
  readonly base: number;
  readonly bits: number;
  readonly label: string;
}

function cidr4(text: string): Cidr4 {
  const [addr, bits] = text.split("/");
  const value = parseStrictIPv4(addr);
  if (value === null) throw new Error(`bad CIDR ${text}`);
  return { base: value, bits: Number(bits), label: text };
}

const BLOCKED_V4: readonly Cidr4[] = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
].map(cidr4);

function inCidr4(value: number, range: Cidr4): boolean {
  if (range.bits === 0) return true;
  const mask = range.bits === 32 ? 0xffffffff : (~0 << (32 - range.bits)) >>> 0;
  return ((value & mask) >>> 0) === ((range.base & mask) >>> 0);
}

/** Strict dotted-quad decimal (no leading zeros except "0"). */
function parseStrictIPv4(text: string): number | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^(0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    value = value * 256 + n;
  }
  return value >>> 0;
}

function parseLegacyNumber(part: string): number | null {
  if (part.length === 0) return null;
  if (/^0[xX][0-9a-fA-F]*$/.test(part)) return part.length === 2 ? 0 : Number.parseInt(part.slice(2), 16);
  if (/^0[0-7]*$/.test(part)) return part.length === 1 ? 0 : Number.parseInt(part.slice(1), 8);
  if (/^[1-9]\d*$/.test(part)) return Number(part);
  return null;
}

/**
 * Legacy `inet_aton` IPv4 parsing (what many resolvers and URL parsers accept). Returns the 32-bit value, or null
 * when the text is not an IPv4 literal in any of those spellings.
 */
export function parseLegacyIPv4(text: string): number | null {
  const trimmed = text.endsWith(".") ? text.slice(0, -1) : text;
  const parts = trimmed.split(".");
  if (parts.length < 1 || parts.length > 4) return null;
  const nums: number[] = [];
  for (const part of parts) {
    const n = parseLegacyNumber(part);
    if (n === null || !Number.isFinite(n)) return null;
    nums.push(n);
  }
  const last = nums[nums.length - 1];
  const head = nums.slice(0, -1);
  if (head.some((n) => n > 255)) return null;
  const tailBits = 8 * (4 - head.length);
  if (last >= 2 ** tailBits) return null;
  let value = 0;
  for (const n of head) value = value * 256 + n;
  value = value * 2 ** tailBits + last;
  return value >>> 0;
}

function formatIPv4(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff).join(".");
}

/** Parses an IPv6 literal (optional brackets / zone id) into 8 16-bit groups, or null. */
export function parseIPv6(text: string): number[] | null {
  let host = text.startsWith("[") && text.endsWith("]") ? text.slice(1, -1) : text;
  const zone = host.indexOf("%");
  if (zone >= 0) host = host.slice(0, zone);
  if (isIP(host) !== 6) return null;

  let tail: number[] = [];
  const lastColon = host.lastIndexOf(":");
  const maybeV4 = host.slice(lastColon + 1);
  if (maybeV4.includes(".")) {
    const v4 = parseStrictIPv4(maybeV4);
    if (v4 === null) return null;
    tail = [(v4 >>> 16) & 0xffff, v4 & 0xffff];
    host = `${host.slice(0, lastColon + 1)}0:0`;
  }

  const halves = host.split("::");
  if (halves.length > 2) return null;
  const toGroups = (s: string): number[] => (s.length === 0 ? [] : s.split(":").map((g) => Number.parseInt(g, 16)));
  const head = toGroups(halves[0]);
  const rest = halves.length === 2 ? toGroups(halves[1]) : [];
  const fill = 8 - head.length - rest.length;
  if (halves.length === 1 && head.length !== 8) return null;
  if (fill < 0) return null;
  const groups = halves.length === 2 ? [...head, ...new Array<number>(fill).fill(0), ...rest] : head;
  if (groups.length !== 8 || groups.some((g) => !Number.isInteger(g) || g < 0 || g > 0xffff)) return null;
  if (tail.length === 2) {
    groups[6] = tail[0];
    groups[7] = tail[1];
  }
  return groups;
}

function formatIPv6(groups: number[]): string {
  return groups.map((g) => g.toString(16).padStart(4, "0")).join(":");
}

interface Cidr6 {
  readonly groups: number[];
  readonly bits: number;
  readonly label: string;
}

function cidr6(text: string): Cidr6 {
  const [addr, bits] = text.split("/");
  const groups = parseIPv6(addr);
  if (!groups) throw new Error(`bad CIDR ${text}`);
  return { groups, bits: Number(bits), label: text };
}

const BLOCKED_V6: readonly Cidr6[] = [
  "::/96",
  "64:ff9b::/96",
  "64:ff9b:1::/48",
  "100::/64",
  "2001::/23",
  "2001:db8::/32",
  "2002::/16",
  "fc00::/7",
  "fd00:ec2::254/128",
  "fe80::/10",
  "fec0::/10",
  "ff00::/8",
].map(cidr6);

function inCidr6(groups: number[], range: Cidr6): boolean {
  let remaining = range.bits;
  for (let i = 0; i < 8 && remaining > 0; i++) {
    const take = Math.min(16, remaining);
    const mask = take === 16 ? 0xffff : (0xffff << (16 - take)) & 0xffff;
    if ((groups[i] & mask) !== (range.groups[i] & mask)) return false;
    remaining -= take;
  }
  return true;
}

function checkV4(value: number): IpVerdict {
  const address = formatIPv4(value);
  const hit = BLOCKED_V4.find((range) => inCidr4(value, range));
  return hit ? { allowed: false, address, family: 4, reason: hit.label } : { allowed: true, address, family: 4 };
}

/**
 * Checks one address or IP-literal host. Accepts dotted quads, the legacy IPv4 spellings, and IPv6 (with or without
 * brackets). Anything else (a hostname, garbage) is not an IP and is BLOCKED with reason `NOT_AN_IP_LITERAL`; callers
 * resolve hostnames first and check every resolved address.
 */
export function checkAddress(input: string): IpVerdict {
  const text = input.trim();
  const v4 = parseLegacyIPv4(text);
  if (v4 !== null) return checkV4(v4);

  const v6 = parseIPv6(text);
  if (v6 === null) return { allowed: false, address: text, family: null, reason: "NOT_AN_IP_LITERAL" };
  const address = formatIPv6(v6);
  // IPv4-mapped ::ffff:a.b.c.d → the IPv4 rules decide.
  if (v6.slice(0, 5).every((g) => g === 0) && v6[5] === 0xffff) {
    const mapped = checkV4(((v6[6] << 16) | v6[7]) >>> 0);
    return mapped.allowed
      ? { allowed: true, address, family: 6 }
      : { allowed: false, address, family: 6, reason: `::ffff:0:0/96 -> ${mapped.reason}` };
  }
  const hit = BLOCKED_V6.find((range) => inCidr6(v6, range));
  return hit ? { allowed: false, address, family: 6, reason: hit.label } : { allowed: true, address, family: 6 };
}

/**
 * True when `host` must be treated as an IP literal and never sent to DNS: a strict or legacy IPv4 spelling, or an
 * IPv6 literal.
 */
export function isIpLiteralHost(host: string): boolean {
  return parseLegacyIPv4(host) !== null || parseIPv6(host) !== null;
}
