import type { SessionIpInfo } from "@actnow/db/schema/auth";

const SESSION_IP_INFO_KEYS = [
  "countryCode",
  "continent",
  "city",
  "region",
  "regionCode",
  "timezone",
  "latitude",
  "longitude",
  "postalCode",
  "asn",
  "asOrganization",
] as const;

/**
 * Reads both the current single-encoded format and the legacy double-encoded
 * format produced by Better Auth's JSON custom field handling.
 */
export function parseSessionIpInfo(value: unknown): SessionIpInfo | null {
  let parsed = value;

  for (
    let attempt = 0;
    attempt < 2 && typeof parsed === "string";
    attempt += 1
  ) {
    try {
      parsed = JSON.parse(parsed) as unknown;
    } catch {
      return null;
    }
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;
  if (record.source !== "cloudflare") {
    return null;
  }

  const ipInfo: SessionIpInfo = { source: "cloudflare" };
  for (const key of SESSION_IP_INFO_KEYS) {
    const entry = record[key];
    if (key === "asn") {
      if (typeof entry === "number" && Number.isFinite(entry)) {
        ipInfo.asn = entry;
      }
      continue;
    }
    if (typeof entry === "string" && entry.trim()) {
      ipInfo[key] = entry.trim();
    }
  }

  return ipInfo;
}
