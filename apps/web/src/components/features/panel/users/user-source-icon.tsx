import {
  countryCodeToFlagEmoji,
  formatLocationSummary,
  getCountryDisplayName,
  getPrimaryLanguageBadge,
  getPrimaryLanguageFlag,
  getPrimaryLanguageLabel,
  getUserSourceFromUserAgent,
  getUserSourceLabel,
  type UserSourceType,
} from "@actnow/common";
import { Badge } from "@/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const USER_SOURCE_META: Record<
  UserSourceType,
  { icon: string; label: string; className: string }
> = {
  mobile: {
    icon: "i-hugeicons-smart-phone-01",
    label: getUserSourceLabel("mobile"),
    className: "text-muted-foreground",
  },
  desktop: {
    icon: "i-hugeicons-computer",
    label: getUserSourceLabel("desktop"),
    className: "text-muted-foreground",
  },
  tablet: {
    icon: "i-hugeicons-tablet-01",
    label: getUserSourceLabel("tablet"),
    className: "text-muted-foreground",
  },
  "ios-app": {
    icon: "i-hugeicons-apple",
    label: getUserSourceLabel("ios-app"),
    className: "text-primary",
  },
  "android-app": {
    icon: "i-hugeicons-android",
    label: getUserSourceLabel("android-app"),
    className: "text-primary",
  },
  unknown: {
    icon: "i-hugeicons-help-circle",
    label: getUserSourceLabel("unknown"),
    className: "text-muted-foreground",
  },
};

interface UserSourceIconProps {
  source?: UserSourceType | null;
  userAgent?: string | null;
  showLabel?: boolean;
  className?: string;
}

export function UserSourceIcon({
  source,
  userAgent,
  showLabel = false,
  className,
}: UserSourceIconProps) {
  const sourceType = source ?? getUserSourceFromUserAgent(userAgent);
  const meta = USER_SOURCE_META[sourceType];

  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={meta.label}
        className={cn(
          "inline-flex items-center p-0 align-middle leading-none",
          showLabel ? "justify-start" : "size-4 shrink-0 justify-center"
        )}
      >
        <span className={cn("inline-flex items-center gap-1.5", className)}>
          <span
            aria-hidden
            className={cn(meta.icon, "size-4", meta.className)}
          />
          {showLabel && <span className="text-sm">{meta.label}</span>}
        </span>
      </TooltipTrigger>
      <TooltipContent>{meta.label}</TooltipContent>
    </Tooltip>
  );
}

export function getAuthProviderMeta(providerId: string | null | undefined): {
  icon: string;
  label: string;
  shortLabel: string;
} {
  switch (providerId?.toLowerCase()) {
    case "google":
      return {
        icon: "i-hugeicons-google",
        label: "Google",
        shortLabel: "Google",
      };
    case "apple":
      return {
        icon: "i-hugeicons-apple",
        label: "Apple",
        shortLabel: "Apple",
      };
    case "credential":
      return {
        icon: "i-hugeicons-mail-01",
        label: "Email and password",
        shortLabel: "Email",
      };
    case "email-otp":
      return {
        icon: "i-hugeicons-mail-01",
        label: "Email code",
        shortLabel: "Code",
      };
    case "magic-link":
      return {
        icon: "i-hugeicons-link-01",
        label: "Magic link",
        shortLabel: "Magic link",
      };
    case "github":
      return {
        icon: "i-hugeicons-github",
        label: "GitHub",
        shortLabel: "GitHub",
      };
    default:
      return {
        icon: "i-hugeicons-key-01",
        label: providerId || "Unknown",
        shortLabel: providerId || "Unknown",
      };
  }
}

export function AuthProviderIcon({
  providerId,
  className,
}: {
  providerId: string | null | undefined;
  className?: string;
}) {
  const meta = getAuthProviderMeta(providerId);
  return <span aria-hidden className={cn(meta.icon, "size-3.5", className)} />;
}

export function AuthProviderBadge({
  providerId,
  compact = false,
  className,
}: {
  providerId: string | null | undefined;
  compact?: boolean;
  className?: string;
}) {
  const meta = getAuthProviderMeta(providerId);
  return (
    <Badge
      className={cn(
        "gap-1 font-normal",
        compact ? "px-1.5 py-0 text-[11px]" : "px-2 py-0.5 text-xs",
        className
      )}
      variant="outline"
    >
      <AuthProviderIcon providerId={providerId} className="size-3" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </Badge>
  );
}

export function UserLanguageBadge({
  language,
  showFullLabel = false,
  className,
}: {
  language?: string | null;
  showFullLabel?: boolean;
  className?: string;
}) {
  const badgeCode = getPrimaryLanguageBadge(language);
  const flag = getPrimaryLanguageFlag(language);
  const nativeLabel = getPrimaryLanguageLabel(language);

  return (
    <Tooltip>
      <TooltipTrigger className="inline-flex align-middle">
        <Badge
          className={cn(
            "cursor-help gap-1 px-1.5 py-0 font-medium text-[11px]",
            className
          )}
          variant="outline"
        >
          <span aria-hidden>{flag}</span>
          <span>
            {showFullLabel ? `${nativeLabel} (${badgeCode})` : badgeCode}
          </span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        Preferred language: {nativeLabel} ({badgeCode})
      </TooltipContent>
    </Tooltip>
  );
}

export function IpLocationInline({
  ipAddress,
  countryCode,
  city,
  region,
  className,
}: {
  ipAddress?: string | null;
  countryCode?: string | null;
  city?: string | null;
  region?: string | null;
  className?: string;
}) {
  const flag = countryCodeToFlagEmoji(countryCode);
  const location = formatLocationSummary({ countryCode, city, region }, "en");
  const countryName = getCountryDisplayName(countryCode, "en");

  if (!ipAddress && !location) {
    return (
      <span className="text-muted-foreground text-xs">No IP or location</span>
    );
  }

  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5",
        className
      )}
    >
      {location && (
        <Tooltip>
          <TooltipTrigger className="inline-flex min-w-0 items-center gap-1 text-left">
            {flag && (
              <span aria-hidden className="text-xs leading-none">
                {flag}
              </span>
            )}
            <span className="truncate text-xs">{location}</span>
          </TooltipTrigger>
          <TooltipContent>
            {[countryName, region, city].filter(Boolean).join(" · ") ||
              location}
          </TooltipContent>
        </Tooltip>
      )}
      {ipAddress && (
        <span className="truncate font-mono text-[11px] text-muted-foreground">
          {ipAddress}
        </span>
      )}
    </div>
  );
}
