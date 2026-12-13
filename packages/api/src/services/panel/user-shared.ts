import {
  getUserSourceFromUserAgent,
  type UserSourceType,
} from "@actnow/common";
import { eq, gte, ilike, lte, or, type SQL } from "@actnow/db";
import { user, type SessionIpInfo } from "@actnow/db/schema/auth";
import { parseSessionIpInfo } from "../../lib/session-ip";

interface BuildUserListConditionsInput {
  search?: string;
  role?: string;
  status?: "ban" | "normal" | undefined;
  dateFrom?: Date;
  dateTo?: Date;
}

export function buildUserListConditions({
  search,
  role,
  status,
  dateFrom,
  dateTo,
}: BuildUserListConditionsInput): SQL[] {
  const conditions: SQL[] = [];

  if (search) {
    const searchCondition = or(
      ilike(user.name, `%${search}%`),
      ilike(user.email, `%${search}%`)
    );
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  if (role) {
    conditions.push(eq(user.role, role));
  }

  if (status === "ban") {
    conditions.push(eq(user.banned, true));
  } else if (status === "normal") {
    conditions.push(eq(user.banned, false));
  }

  if (dateFrom) {
    conditions.push(gte(user.createdAt, dateFrom));
  }

  if (dateTo) {
    conditions.push(lte(user.createdAt, dateTo));
  }

  return conditions;
}

export function toDateOrNull(
  value: Date | number | string | null | undefined
): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function pickNewerDate(
  a: Date | number | string | null | undefined,
  b: Date | number | string | null | undefined
): Date | null {
  const dateA = toDateOrNull(a);
  const dateB = toDateOrNull(b);
  if (!dateA) return dateB;
  if (!dateB) return dateA;
  return dateA.getTime() >= dateB.getTime() ? dateA : dateB;
}

export function dedupeProviders(
  providers: Array<string | null | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of providers) {
    const normalized = item?.trim();
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

export interface MergedLoginSnapshot {
  lastSignedIn: Date | null;
  lastLoginIp: string | null;
  lastLoginIpInfo: SessionIpInfo | null;
  lastLoginCountryCode: string | null;
  lastLoginCity: string | null;
  lastLoginUserAgent: string | null;
  lastLoginSource: UserSourceType;
  lastLoginProvider: string | null;
  authProviders: string[];
}

export function resolveMergedLoginSnapshot(input: {
  persistedLoginAt?: Date | number | string | null;
  persistedIp?: string | null;
  persistedIpInfo?: unknown;
  persistedUserAgent?: string | null;
  persistedProvider?: string | null;
  sessionTimestamp?: Date | number | string | null;
  sessionIp?: string | null;
  sessionIpInfo?: unknown;
  sessionUserAgent?: string | null;
  accountProviders?: string[];
}): MergedLoginSnapshot {
  const persistedAt = toDateOrNull(input.persistedLoginAt);
  const sessionAt = toDateOrNull(input.sessionTimestamp);
  const lastSignedIn = pickNewerDate(sessionAt, persistedAt);

  const preferSession =
    sessionAt && (!persistedAt || sessionAt.getTime() >= persistedAt.getTime());

  const sessionIp = input.sessionIp?.trim() || null;
  const persistedIp = input.persistedIp?.trim() || null;
  const lastLoginIp = preferSession
    ? (sessionIp ?? persistedIp)
    : (persistedIp ?? sessionIp);

  const parsedSessionIpInfo = parseSessionIpInfo(input.sessionIpInfo);
  const parsedPersistedIpInfo = parseSessionIpInfo(input.persistedIpInfo);
  // Do not attribute a prior location to a different IP when the latest
  // request lacks geolocation data.
  const sameIp = sessionIp === persistedIp;
  const lastLoginIpInfo = preferSession
    ? (parsedSessionIpInfo ??
      (sameIp || !sessionIp ? parsedPersistedIpInfo : null))
    : (parsedPersistedIpInfo ??
      (sameIp || !persistedIp ? parsedSessionIpInfo : null));

  const sessionUa = input.sessionUserAgent?.trim() || null;
  const persistedUa = input.persistedUserAgent?.trim() || null;
  const lastLoginUserAgent = preferSession
    ? (sessionUa ?? persistedUa)
    : (persistedUa ?? sessionUa);

  const accountProviders = input.accountProviders ?? [];
  const lastLoginProvider =
    input.persistedProvider?.trim() || accountProviders[0] || null;
  const authProviders = dedupeProviders([
    ...accountProviders,
    lastLoginProvider,
  ]);

  return {
    lastSignedIn,
    lastLoginIp,
    lastLoginIpInfo,
    lastLoginCountryCode: lastLoginIpInfo?.countryCode ?? null,
    lastLoginCity: lastLoginIpInfo?.city ?? null,
    lastLoginUserAgent,
    lastLoginSource: getUserSourceFromUserAgent(lastLoginUserAgent),
    lastLoginProvider,
    authProviders,
  };
}
