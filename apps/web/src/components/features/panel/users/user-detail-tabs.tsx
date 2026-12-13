import {
  countryCodeToFlagEmoji,
  formatLocationSummary,
  parseUserAgentSummary,
} from "@actnow/common";
import { formatDistanceToNow } from "date-fns";
import { useState } from "react";
import { SubscriptionStatusBadge } from "@/components/features/common/subscription/subscription-status-badge";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatDateTime } from "@/lib/formatters";
import type { client } from "@/lib/orpc";
import { getBillingCycleLabel, getPlanLabel } from "@/lib/subscription";
import {
  AuthProviderBadge,
  AuthProviderIcon,
  getAuthProviderMeta,
  UserSourceIcon,
} from "./user-source-icon";

type UserDetailResponse = Awaited<ReturnType<typeof client.panel.user.getById>>;
type UserDetail = NonNullable<UserDetailResponse>;

interface UserDetailTabsProps {
  user: UserDetail;
}

export function UserDetailTabs({ user }: UserDetailTabsProps) {
  const [detailTab, setDetailTab] = useState("security");

  const { subscription, sessions: sortedSessions } = user;
  const [nowMs] = useState(() => Date.now());
  const activeSessionCount = sortedSessions.filter(
    (s) => new Date(s.expiresAt).getTime() > nowMs
  ).length;

  const hasPersistedSnapshot = Boolean(
    user.lastLoginAt ||
    user.lastLoginIp ||
    user.lastLoginIpInfo ||
    user.lastLoginUserAgent
  );

  return (
    <section>
      <Tabs onValueChange={setDetailTab} value={detailTab}>
        <TabsList className="mb-3">
          <TabsTrigger value="security">
            Sessions ({sortedSessions.length})
          </TabsTrigger>
          <TabsTrigger value="subscription">Subscription</TabsTrigger>
        </TabsList>

        <TabsContent className="space-y-5" value="security">
          <div>
            <h3 className="mb-2.5 font-medium text-sm">
              Linked accounts ({user.accounts?.length ?? 0})
            </h3>
            {user.accounts && user.accounts.length > 0 ? (
              <div className="space-y-2">
                {user.accounts.map((account) => {
                  const providerMeta = getAuthProviderMeta(account.providerId);
                  return (
                    <div
                      className="flex items-center justify-between rounded-lg border p-3"
                      key={account.id}
                    >
                      <div className="flex items-center gap-2">
                        <AuthProviderIcon
                          className="size-4"
                          providerId={account.providerId}
                        />
                        <span className="font-medium text-sm">
                          {providerMeta.label}
                        </span>
                        <span className="font-mono text-muted-foreground text-xs">
                          ({account.providerId})
                        </span>
                      </div>
                      <span className="text-muted-foreground text-xs">
                        Linked on {formatDateTime(account.createdAt, "-")}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm">
                No linked accounts
              </p>
            )}
          </div>

          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <h3 className="font-medium text-sm">
                Recent sessions ({sortedSessions.length} shown,{" "}
                {activeSessionCount} active)
              </h3>
            </div>

            {sortedSessions.length > 0 ? (
              <div className="space-y-2.5">
                {sortedSessions.map((sessionItem) => {
                  const isActive =
                    new Date(sessionItem.expiresAt).getTime() > nowMs;
                  const ipInfo = sessionItem.ipInfo;
                  const flag = countryCodeToFlagEmoji(ipInfo?.countryCode);
                  const location = formatLocationSummary(ipInfo, "en");
                  const ispAndTz = [
                    ipInfo?.asOrganization,
                    ipInfo?.asn ? `AS${ipInfo.asn}` : null,
                    ipInfo?.timezone,
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <Card key={sessionItem.id} size="sm">
                      <CardContent className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge
                              className="px-1.5 py-0 text-[11px]"
                              variant={isActive ? "default" : "secondary"}
                            >
                              {isActive ? "Active" : "Expired"}
                            </Badge>
                            <UserSourceIcon
                              showLabel
                              source={sessionItem.source}
                              userAgent={sessionItem.userAgent}
                            />
                            {sessionItem.userAgent && (
                              <Tooltip>
                                <TooltipTrigger className="max-w-[220px] truncate text-left text-muted-foreground text-xs">
                                  {parseUserAgentSummary(sessionItem.userAgent)}
                                </TooltipTrigger>
                                <TooltipContent className="max-w-sm break-all">
                                  {sessionItem.userAgent}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                          <span className="text-muted-foreground text-xs">
                            Last active:{" "}
                            {sessionItem.updatedAt
                              ? formatDistanceToNow(
                                  new Date(sessionItem.updatedAt),
                                  { addSuffix: true }
                                )
                              : "-"}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-muted-foreground">
                              IP / Location:
                            </span>
                            {sessionItem.ipAddress ? (
                              <span className="font-mono">
                                {sessionItem.ipAddress}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                Not recorded
                              </span>
                            )}
                            {location && (
                              <span className="inline-flex items-center gap-1 text-muted-foreground">
                                · {flag && <span aria-hidden>{flag}</span>}
                                <span>{location}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-muted-foreground">
                              Network / Time zone:
                            </span>
                            <span>{ispAndTz || "-"}</span>
                          </div>

                          <div className="text-muted-foreground">
                            Created:{" "}
                            {formatDateTime(sessionItem.createdAt, "-")}
                          </div>

                          <div className="text-muted-foreground">
                            Expires:{" "}
                            {formatDateTime(sessionItem.expiresAt, "-")}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : hasPersistedSnapshot ? (
              <Card size="sm">
                <CardHeader className="border-b">
                  <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>Last recorded sign-in</span>
                    <Badge variant="secondary">No active sessions</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <p className="text-muted-foreground">
                    The last sign-in details are still available after a session
                    ends.
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <span className="text-muted-foreground">Signed in: </span>
                      <span>{formatDateTime(user.lastLoginAt, "-")}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">Method:</span>
                      {user.lastLoginProvider ? (
                        <AuthProviderBadge
                          compact
                          providerId={user.lastLoginProvider}
                        />
                      ) : (
                        <span>-</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-muted-foreground">Device:</span>
                      <UserSourceIcon
                        showLabel
                        source={user.lastLoginSource}
                        userAgent={user.lastLoginUserAgent}
                      />
                    </div>
                    <div>
                      <span className="text-muted-foreground">
                        IP address:{" "}
                      </span>
                      <span className="font-mono">
                        {user.lastLoginIp || "-"}
                      </span>
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-muted-foreground">
                        Location / ISP:{" "}
                      </span>
                      <span>
                        {[
                          countryCodeToFlagEmoji(
                            user.lastLoginIpInfo?.countryCode
                          ),
                          formatLocationSummary(user.lastLoginIpInfo, "en"),
                          user.lastLoginIpInfo?.asOrganization,
                          user.lastLoginIpInfo?.asn
                            ? `AS${user.lastLoginIpInfo.asn}`
                            : null,
                          user.lastLoginIpInfo?.timezone,
                        ]
                          .filter(Boolean)
                          .join(" · ") || "No location data"}
                      </span>
                    </div>
                    {user.lastLoginUserAgent && (
                      <div className="sm:col-span-2">
                        <span className="text-muted-foreground">
                          User agent:{" "}
                        </span>
                        <Tooltip>
                          <TooltipTrigger className="max-w-full truncate text-left align-bottom">
                            <span className="cursor-help underline decoration-dotted">
                              {parseUserAgentSummary(user.lastLoginUserAgent)}
                            </span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm break-all">
                            {user.lastLoginUserAgent}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            ) : (
              <p className="text-muted-foreground text-sm">
                No sessions or sign-in history.
              </p>
            )}
          </div>
        </TabsContent>

        <TabsContent className="space-y-2" value="subscription">
          <div className="space-y-2 rounded-lg border p-3">
            <InfoRow label="Plan" value={getPlanLabel(subscription.plan)} />
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Status</span>
              <SubscriptionStatusBadge status={subscription.status} />
            </div>
            <InfoRow
              label="Billing cycle"
              value={getBillingCycleLabel(subscription.cycle)}
            />
            <InfoRow
              label="Period ends"
              value={
                subscription.cycle === "lifetime"
                  ? "Lifetime"
                  : formatDateTime(subscription.periodEnd, "-")
              }
            />
            <InfoRow
              label="Updated"
              value={formatDateTime(subscription.updatedAt, "-")}
            />
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span>{value}</span>
    </div>
  );
}
