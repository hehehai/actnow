import { formatDistanceToNow } from "date-fns";
import { SubscriptionStatusBadge } from "@/components/features/common/subscription/subscription-status-badge";
import { SortableColumnHeader } from "@/components/shared/data-table";
import { createSelectionColumn } from "@/components/shared/data-table/column-helpers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { formatDateTime } from "@/lib/formatters";
import type { client } from "@/lib/orpc";
import type { ColumnDef } from "@/lib/react-table";
import { UserRowActions } from "./user-row-actions";
import {
  AuthProviderBadge,
  IpLocationInline,
  UserLanguageBadge,
  UserSourceIcon,
} from "./user-source-icon";

// Type from oRPC API response
type UserListResponse = Awaited<ReturnType<typeof client.panel.user.list>>;
export type UserRow = UserListResponse["items"][number];

interface CreateUserColumnsOptions {
  sortOrder?: "asc" | "desc";
  onSortChange?: (order: "asc" | "desc") => void;
}

export function createUserColumns(
  options?: CreateUserColumnsOptions
): ColumnDef<UserRow>[] {
  return [
    createSelectionColumn<UserRow>(),
    {
      accessorKey: "user",
      header: "User",
      size: 240,
      cell: ({ row }) => {
        const { name, email, image, banned, banReason, primaryLanguage } =
          row.original;
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar className="size-8 shrink-0">
              <AvatarImage alt={name} src={image ?? undefined} />
              <AvatarFallback>{name?.charAt(0) ?? "?"}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-medium">{name}</span>
                <UserLanguageBadge language={primaryLanguage} />
                {banned && (
                  <>
                    <Badge
                      className="px-1.5 py-0 text-[11px]"
                      variant="destructive"
                    >
                      Banned
                    </Badge>
                    {banReason && (
                      <Tooltip>
                        <TooltipTrigger>
                          <span className="i-hugeicons-information-circle size-4 text-muted-foreground" />
                        </TooltipTrigger>
                        <TooltipContent>{banReason}</TooltipContent>
                      </Tooltip>
                    )}
                  </>
                )}
              </div>
              <span className="truncate text-muted-foreground text-xs">
                {email}
              </span>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "role",
      header: "Role",
      size: 88,
      cell: ({ row }) => {
        const role = row.original.role;
        return (
          <Badge variant={role === "ADMIN" ? "default" : "secondary"}>
            {role === "ADMIN" ? "Admin" : "User"}
          </Badge>
        );
      },
    },
    {
      accessorKey: "subscription",
      header: "Subscription",
      size: 132,
      cell: ({ row }) => {
        const subscription = row.original.subscription;
        const planLabel =
          subscription.plan === "PRO_PLUS"
            ? "Pro+"
            : subscription.plan === "PRO"
              ? "Pro"
              : null;
        return (
          <div className="flex flex-wrap items-center gap-1">
            <SubscriptionStatusBadge shape="dot" status={subscription.status} />
            {planLabel && (
              <Badge className="px-1.5 py-0 text-[11px]" variant="outline">
                {subscription.provider === "manual"
                  ? `Manual ${planLabel}`
                  : planLabel}
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: "authSource",
      header: "Sign-in / Device",
      size: 156,
      cell: ({ row }) => {
        const { authProviders, lastLoginProvider, lastLoginSource } =
          row.original;
        const providers = authProviders.length
          ? authProviders
          : lastLoginProvider
            ? [lastLoginProvider]
            : [];

        return (
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-1">
              {providers.length > 0 ? (
                providers
                  .slice(0, 2)
                  .map((providerId) => (
                    <AuthProviderBadge
                      compact
                      key={providerId}
                      providerId={providerId}
                    />
                  ))
              ) : (
                <span className="text-muted-foreground text-xs">-</span>
              )}
              {providers.length > 2 && (
                <Badge className="px-1 py-0 text-[11px]" variant="secondary">
                  +{providers.length - 2}
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1 text-muted-foreground text-xs">
              <UserSourceIcon
                className="text-xs"
                showLabel
                source={lastLoginSource}
              />
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "lastSignedIn",
      header: "Last sign-in / Location",
      size: 220,
      cell: ({ row }) => {
        const {
          lastSignedIn,
          lastLoginIp,
          lastLoginCountryCode,
          lastLoginCity,
          authProviders,
        } = row.original;

        if (!lastSignedIn) {
          if (authProviders.length > 0) {
            return (
              <Tooltip>
                <TooltipTrigger className="text-left">
                  <span className="text-muted-foreground text-xs">
                    No recent record
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  No sign-in data is available. The IP address and location will
                  appear after the next sign-in.
                </TooltipContent>
              </Tooltip>
            );
          }
          return <span className="text-muted-foreground text-sm">Never</span>;
        }

        return (
          <div className="flex min-w-0 flex-col gap-0.5">
            <Tooltip>
              <TooltipTrigger className="w-fit text-left">
                <span className="text-sm">
                  {formatDistanceToNow(new Date(lastSignedIn), {
                    addSuffix: true,
                  })}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                Last sign-in: {formatDateTime(lastSignedIn, "-")}
              </TooltipContent>
            </Tooltip>
            <IpLocationInline
              city={lastLoginCity}
              countryCode={lastLoginCountryCode}
              ipAddress={lastLoginIp}
            />
          </div>
        );
      },
    },
    {
      accessorKey: "createdAt",
      header: () => (
        <SortableColumnHeader
          onSort={() => {
            const next = options?.sortOrder === "desc" ? "asc" : "desc";
            options?.onSortChange?.(next);
          }}
          sortDirection={options?.sortOrder ?? null}
          title="Created At"
        />
      ),
      size: 175,
      cell: ({ row }) => {
        const createdAt = row.original.createdAt;
        return (
          <span className="text-muted-foreground text-xs">
            {formatDateTime(createdAt, "-")}
          </span>
        );
      },
    },
    {
      id: "actions",
      header: () => <div className="text-right">Actions</div>,
      size: 210,
      enableSorting: false,
      cell: ({ row }) => <UserRowActions user={row.original} />,
    },
  ];
}
