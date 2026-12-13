import {
  countryCodeToFlagEmoji,
  formatLocationSummary,
  getPrimaryLanguageBadge,
  getPrimaryLanguageFlag,
  getPrimaryLanguageLabel,
  parseUserAgentSummary,
} from "@actnow/common";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import type { ReactNode } from "react";
import { useState } from "react";
import { toast } from "sonner";
import { SubscriptionStatusBadge } from "@/components/features/common/subscription/subscription-status-badge";
import { confirmDialog } from "@/components/shared/confirm-dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCopy } from "@/hooks/use-copy";
import { formatDateTime } from "@/lib/formatters";
import { orpc } from "@/lib/orpc";
import { userDetailSheet } from "@/stores/handlers";
import { BanDialog } from "./ban-dialog";
import type { UserRow } from "./columns";
import { ManualSubscriptionDialog } from "./manual-subscription-dialog";
import { useUserActions } from "./use-user-actions";
import { UserDetailSkeleton } from "./user-detail-skeleton";
import { UserDetailTabs } from "./user-detail-tabs";
import { UserFormDialog } from "./user-form-dialog";
import {
  AuthProviderBadge,
  UserLanguageBadge,
  UserSourceIcon,
} from "./user-source-icon";

export function UserDetailSheet() {
  return (
    <Sheet<{ userId: string }> handle={userDetailSheet}>
      {({ payload }) =>
        payload && <UserDetailContent userId={payload.userId} />
      }
    </Sheet>
  );
}

function UserDetailContent({ userId }: { userId: string }) {
  const actions = useUserActions();
  const { copy } = useCopy();
  const [editOpen, setEditOpen] = useState(false);
  const [banOpen, setBanOpen] = useState(false);
  const [subscriptionOpen, setSubscriptionOpen] = useState(false);

  const { data: user, isLoading: isUserLoading } = useQuery(
    orpc.panel.user.getById.queryOptions({
      input: { id: userId },
    })
  );

  const { data: stats, isLoading: isStatsLoading } = useQuery(
    orpc.panel.user.getUserStats.queryOptions({
      input: { id: userId },
    })
  );

  const handleCopyUserId = async () => {
    if (user) {
      const success = await copy(user.id);
      if (success) {
        toast.success("User ID copied");
      }
    }
  };

  const handleCopyEmail = async () => {
    if (user) {
      const success = await copy(user.email);
      if (success) {
        toast.success("Email copied");
      }
    }
  };

  const handleCopyIp = async (ip: string) => {
    const success = await copy(ip);
    if (success) {
      toast.success("IP address copied");
    }
  };

  const handleUpdate = async (data: {
    name: string;
    email: string;
    password?: string;
    role: "ADMIN" | "USER";
    image?: string | null;
  }) => {
    if (user) {
      await actions.update.mutateAsync({
        id: user.id,
        name: data.name,
        role: data.role,
        image: data.image,
        password: data.password,
      });
    }
  };

  const handleBan = async (targetUserId: string, reason: string) => {
    await actions.ban.mutateAsync({ id: targetUserId, reason });
    setBanOpen(false);
  };

  const handleUnban = async () => {
    if (user) {
      await actions.unban.mutateAsync({ id: user.id });
    }
  };

  const handleDelete = () => {
    if (!user) return;
    confirmDialog.openWithPayload({
      title: "Delete User",
      description: (
        <>
          Delete <strong>{user.name || user.email}</strong>? This action cannot
          be undone.
        </>
      ),
      confirmText: "Delete",
      variant: "destructive",
      onConfirm: async () => {
        await actions.remove.mutateAsync({ id: user.id });
        userDetailSheet.close();
      },
    });
  };

  const isLoading = isUserLoading || isStatsLoading;

  // Create a UserRow-compatible object for edit / ban dialogs
  const userRow: UserRow | null = user
    ? {
        id: user.id,
        name: user.name,
        email: user.email,
        primaryLanguage: user.primaryLanguage,
        role: user.role === "ADMIN" ? "ADMIN" : "USER",
        image: user.image,
        banned: user.banned,
        banReason: user.banReason,
        createdAt: user.createdAt,
        lastSignedIn: user.lastLoginAt,
        lastLoginIp: user.lastLoginIp,
        lastLoginCountryCode: user.lastLoginIpInfo?.countryCode ?? null,
        lastLoginCity: user.lastLoginIpInfo?.city ?? null,
        lastLoginSource: user.lastLoginSource,
        lastLoginProvider: user.lastLoginProvider,
        authProviders: user.authProviders,
        subscription: user.subscription,
      }
    : null;

  const ipInfo = user?.lastLoginIpInfo ?? null;
  const locationLabel = formatLocationSummary(ipInfo, "en");
  const flagEmoji = countryCodeToFlagEmoji(ipInfo?.countryCode);
  const networkMeta = [
    ipInfo?.timezone,
    ipInfo?.asOrganization,
    ipInfo?.asn ? `AS${ipInfo.asn}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <SheetContent
        className="h-full border-none bg-transparent p-3 shadow-none data-[side=right]:max-w-3xl data-[side=right]:sm:max-w-3xl"
        showCloseButton={false}
        side="right"
      >
        <div className="flex h-full w-full flex-col gap-4 rounded-xl bg-background shadow-lg">
          {isLoading || !user ? (
            <UserDetailSkeleton />
          ) : (
            <>
              {/* Fixed Header */}
              <div className="shrink-0">
                <SheetHeader className="flex-row items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <Avatar className="size-11">
                      <AvatarImage
                        alt={user.name}
                        src={user.image ?? undefined}
                      />
                      <AvatarFallback className="text-base">
                        {user.name?.charAt(0) ?? "?"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex flex-1 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SheetTitle className="text-base leading-none">
                          {user.name}
                        </SheetTitle>
                        <UserLanguageBadge language={user.primaryLanguage} />
                        <Badge
                          variant={
                            user.role === "ADMIN" ? "default" : "secondary"
                          }
                        >
                          {user.role === "ADMIN" ? "Admin" : "User"}
                        </Badge>
                        {user.banned && (
                          <Badge variant="destructive">Banned</Badge>
                        )}
                      </div>
                      <SheetDescription className="leading-none">
                        {user.email}
                      </SheetDescription>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {user.banned && user.banReason && (
                      <Tooltip>
                        <TooltipTrigger>
                          <Badge variant="destructive">Ban reason</Badge>
                        </TooltipTrigger>
                        <TooltipContent>{user.banReason}</TooltipContent>
                      </Tooltip>
                    )}
                    <SheetClose
                      aria-label="Close"
                      className={buttonVariants({
                        size: "icon-sm",
                        variant: "outline",
                      })}
                    >
                      <span className="i-hugeicons-cancel-01 text-lg" />
                    </SheetClose>
                  </div>
                </SheetHeader>

                {/* Actions bar */}
                <div className="flex flex-wrap items-center gap-2 px-4 pb-2">
                  <Button
                    onClick={handleCopyUserId}
                    size="sm"
                    variant="outline"
                  >
                    <span className="i-hugeicons-copy-01 size-3.5" />
                    Copy ID
                  </Button>
                  <Button onClick={handleCopyEmail} size="sm" variant="outline">
                    <span className="i-hugeicons-mail-01 size-3.5" />
                    Copy email
                  </Button>
                  <Separator
                    className="h-5 data-[orientation=vertical]:self-center"
                    orientation="vertical"
                  />
                  <Button
                    onClick={() => setEditOpen(true)}
                    size="sm"
                    variant="outline"
                  >
                    <span className="i-hugeicons-user-edit-01 size-3.5" />
                    Edit
                  </Button>
                  <Button
                    onClick={() => setSubscriptionOpen(true)}
                    size="sm"
                    variant="outline"
                  >
                    <span className="i-hugeicons-crown size-3.5" />
                    Manage subscription
                  </Button>
                  {user.banned ? (
                    <Button
                      disabled={actions.unban.isPending}
                      onClick={handleUnban}
                      size="sm"
                      variant="outline"
                    >
                      <span className="i-hugeicons-lock-key size-3.5" />
                      {actions.unban.isPending ? "Unbanning..." : "Unban"}
                    </Button>
                  ) : (
                    <Button
                      onClick={() => setBanOpen(true)}
                      size="sm"
                      variant="outline"
                    >
                      <span className="i-hugeicons-unavailable size-3.5" />
                      Ban
                    </Button>
                  )}
                  <Button
                    disabled={user.role === "ADMIN" || actions.remove.isPending}
                    onClick={handleDelete}
                    size="sm"
                    variant="destructive"
                  >
                    <span className="i-hugeicons-delete-02 size-3.5" />
                    Delete
                  </Button>
                </div>
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto px-4 pb-4">
                <div className="flex flex-col gap-5">
                  {/* Top Summary Card: Locale, Auth Provider, Last Login, IP, Geo, Device */}
                  <Card size="sm">
                    <CardHeader className="border-b">
                      <CardTitle className="flex items-center justify-between text-sm">
                        <span>Sign-in and location</span>
                        <SubscriptionStatusBadge
                          shape="dot"
                          status={user.subscription?.status ?? "FREE"}
                        />
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <SummaryItem
                        label="Preferred language"
                        value={
                          <span className="inline-flex items-center gap-1.5 text-sm">
                            <span aria-hidden>
                              {getPrimaryLanguageFlag(user.primaryLanguage)}
                            </span>
                            <span className="font-medium">
                              {getPrimaryLanguageLabel(user.primaryLanguage)}
                            </span>
                            <span className="text-muted-foreground text-xs">
                              {getPrimaryLanguageBadge(user.primaryLanguage)}
                            </span>
                          </span>
                        }
                      />

                      <SummaryItem
                        label="Sign-in methods"
                        value={
                          user.authProviders.length > 0 ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {user.authProviders.map((providerId) => (
                                <AuthProviderBadge
                                  key={providerId}
                                  providerId={providerId}
                                />
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              Unknown
                            </span>
                          )
                        }
                      />

                      <SummaryItem
                        label="Last sign-in"
                        value={
                          user.lastLoginAt ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="font-medium text-sm">
                                {formatDistanceToNow(
                                  new Date(user.lastLoginAt),
                                  { addSuffix: true }
                                )}
                              </span>
                              <span className="text-muted-foreground text-xs">
                                {formatDateTime(user.lastLoginAt, "-")}
                              </span>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              {user.authProviders.length > 0
                                ? "No recent record"
                                : "Never"}
                            </span>
                          )
                        }
                      />

                      <SummaryItem
                        label="Device"
                        value={
                          <div className="flex flex-col gap-0.5">
                            <UserSourceIcon
                              showLabel
                              source={user.lastLoginSource}
                            />
                            {user.lastLoginUserAgent && (
                              <Tooltip>
                                <TooltipTrigger className="w-fit max-w-full text-left">
                                  <span className="block max-w-[240px] cursor-help truncate text-muted-foreground text-xs">
                                    {parseUserAgentSummary(
                                      user.lastLoginUserAgent
                                    )}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent className="max-w-sm break-all">
                                  {user.lastLoginUserAgent}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        }
                      />

                      <SummaryItem
                        label="Last IP address"
                        value={
                          user.lastLoginIp ? (
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-sm">
                                {user.lastLoginIp}
                              </span>
                              <Button
                                aria-label="Copy IP address"
                                onClick={() => handleCopyIp(user.lastLoginIp!)}
                                size="icon-xs"
                                type="button"
                                variant="ghost"
                              >
                                <span className="i-hugeicons-copy-01 size-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              Not recorded
                            </span>
                          )
                        }
                      />

                      <SummaryItem
                        label="Location / Time zone / ASN"
                        value={
                          locationLabel || networkMeta ? (
                            <div className="flex flex-col gap-0.5">
                              <span className="inline-flex items-center gap-1 font-medium text-sm">
                                {flagEmoji && (
                                  <span aria-hidden>{flagEmoji}</span>
                                )}
                                <span>
                                  {locationLabel ||
                                    ipInfo?.countryCode ||
                                    "Unknown location"}
                                </span>
                                {ipInfo?.region &&
                                  ipInfo.region !== ipInfo.city && (
                                    <span className="font-normal text-muted-foreground text-xs">
                                      ({ipInfo.region})
                                    </span>
                                  )}
                              </span>
                              {networkMeta && (
                                <span className="text-muted-foreground text-xs">
                                  {networkMeta}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-sm">
                              No location data
                            </span>
                          )
                        }
                      />
                    </CardContent>
                  </Card>

                  {/* Statistics */}
                  <section>
                    <h3 className="mb-2.5 font-medium text-sm">
                      Post statistics
                    </h3>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border p-3">
                        <p className="font-semibold text-2xl tabular-nums">
                          {stats?.totalPosts ?? 0}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          Total posts
                        </p>
                      </div>
                      <div className="rounded-lg border p-3">
                        <p className="font-semibold text-2xl tabular-nums">
                          {stats?.publishedPosts ?? 0}
                        </p>
                        <p className="text-muted-foreground text-xs">
                          Published posts
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* Account Info */}
                  <section>
                    <h3 className="mb-2.5 font-medium text-sm">
                      Account and subscription
                    </h3>
                    <div className="space-y-2 rounded-lg border p-3">
                      <InfoRow
                        label="Current plan"
                        value={`${
                          user.subscription.plan === "PRO_PLUS"
                            ? "Pro+"
                            : user.subscription.plan === "PRO"
                              ? "Pro"
                              : "Free"
                        }${
                          user.subscription.provider === "manual"
                            ? " (manual grant)"
                            : user.subscription.provider
                              ? ` (${user.subscription.provider})`
                              : ""
                        }`}
                      />
                      <InfoRow
                        label="Subscription expires"
                        value={
                          user.subscription.cycle === "lifetime"
                            ? "Lifetime"
                            : formatDateTime(user.subscription.periodEnd, "—")
                        }
                      />
                      <InfoRow
                        label="Created"
                        value={formatDateTime(user.createdAt, "-")}
                      />
                      <InfoRow
                        label="Updated"
                        value={formatDateTime(user.updatedAt, "-")}
                      />
                      <InfoRow
                        label="Email verified"
                        value={user.emailVerified ? "Yes" : "No"}
                      />
                    </div>
                  </section>

                  <section>
                    <UserDetailTabs user={user} />
                  </section>
                </div>
              </div>
            </>
          )}
        </div>
      </SheetContent>

      {userRow && (
        <>
          <UserFormDialog
            mode="edit"
            onOpenChange={setEditOpen}
            onSubmit={handleUpdate}
            open={editOpen}
            user={userRow}
          />

          <BanDialog
            onConfirm={handleBan}
            onOpenChange={setBanOpen}
            open={banOpen}
            user={userRow}
          />

          <ManualSubscriptionDialog
            onOpenChange={setSubscriptionOpen}
            open={subscriptionOpen}
            user={userRow}
          />
        </>
      )}
    </>
  );
}

function SummaryItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-muted/35 p-2.5">
      <span className="text-muted-foreground text-xs">{label}</span>
      <div>{value}</div>
    </div>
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
