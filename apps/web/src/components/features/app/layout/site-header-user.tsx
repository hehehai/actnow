import { UserRole } from "@actnow/common";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { getInitials } from "@/lib/formatters";
import { orpc } from "@/lib/orpc";

interface SiteHeaderUserProps {
  initialUser: {
    id: string;
    name: string;
    email: string;
    image?: string | null;
    role?: string | null;
  };
}

export function SiteHeaderUser({ initialUser }: SiteHeaderUserProps) {
  const navigate = useNavigate();
  const { data: session } = authClient.useSession();

  // Use session data if available, otherwise use initial user data from server
  const user = session?.user ?? initialUser;
  const { data: profile } = useQuery({
    ...orpc.app.user.getProfile.queryOptions(),
    enabled: !!user?.id,
  });
  const displayUser = {
    ...user,
    name: profile?.name ?? user.name,
    email: profile?.email ?? user.email,
    image: profile ? profile.image : user.image,
  };
  const isAdmin = user.role === UserRole.ADMIN;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            className="h-8.5 max-w-40 gap-2 rounded-full border-border/80 bg-card/85 pl-1.5 pr-2.5 text-xs font-medium text-foreground shadow-none hover:bg-card"
            size="sm"
            variant="outline"
          >
            <Avatar className="size-5.5" size="sm">
              <AvatarImage
                alt={displayUser.name}
                size="sm"
                src={displayUser.image ?? undefined}
              />
              <AvatarFallback className="text-[11px]">
                {getInitials(displayUser.name, { fallback: "?" })}
              </AvatarFallback>
            </Avatar>
            <span className="hidden truncate sm:inline">
              {displayUser.name}
            </span>
            <span
              aria-hidden="true"
              className="i-hugeicons-arrow-down-01 size-3 shrink-0 text-muted-foreground"
            />
          </Button>
        }
      />

      <DropdownMenuContent
        align="end"
        className="w-60 rounded-2xl border border-border/90 bg-card/98 p-1.5 shadow-[var(--shadow-card-featured)] ring-0 backdrop-blur-xl"
        sideOffset={10}
      >
        {/* User Identity Header */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-2.5 px-2.5 py-2 font-normal">
            <Avatar className="size-8 shrink-0">
              <AvatarImage
                alt={displayUser.name}
                src={displayUser.image ?? undefined}
              />
              <AvatarFallback className="text-xs">
                {getInitials(displayUser.name, { fallback: "?" })}
              </AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col gap-0.5">
              <p className="truncate text-xs font-medium leading-none text-foreground">
                {displayUser.name}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">
                {displayUser.email}
              </p>
            </div>
          </DropdownMenuLabel>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="my-1 bg-border/80" />

        {/* Admin Panel (only visible to admins) */}
        {isAdmin ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuItem
                className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium focus:bg-app-subtle"
                onClick={() => navigate({ to: "/panel" })}
              >
                <span
                  aria-hidden="true"
                  className="i-hugeicons-dashboard-browsing size-4 text-brand"
                />
                <span>Content management</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator className="my-1 bg-border/80" />
          </>
        ) : null}

        {/* Account Management */}
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-2.5 pb-1 pt-1 text-[10.5px] font-medium uppercase tracking-[0.1em] text-muted-foreground/80">
            Account
          </DropdownMenuLabel>

          <DropdownMenuItem
            className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px] focus:bg-app-subtle"
            render={<Link to="/account" />}
          >
            <span
              aria-hidden="true"
              className="i-hugeicons-home-01 size-4 text-muted-foreground"
            />
            <span>Your space</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px] focus:bg-app-subtle"
            render={<Link to="/account/profile" />}
          >
            <span
              aria-hidden="true"
              className="i-hugeicons-user-account size-4 text-muted-foreground"
            />
            <span>Profile</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px] focus:bg-app-subtle"
            render={<Link to="/account/subscription" />}
          >
            <span
              aria-hidden="true"
              className="i-hugeicons-credit-card size-4 text-muted-foreground"
            />
            <span>Subscription</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px] focus:bg-app-subtle"
            render={<Link to="/account/settings" />}
          >
            <span
              aria-hidden="true"
              className="i-hugeicons-account-setting-03 size-4 text-muted-foreground"
            />
            <span>Settings</span>
          </DropdownMenuItem>

          <DropdownMenuItem
            className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px] focus:bg-app-subtle"
            render={<Link to="/feedback" />}
          >
            <span
              aria-hidden="true"
              className="i-hugeicons-chat-feedback-01 size-4 text-muted-foreground"
            />
            <span>Feedback</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="my-1 bg-border/80" />

        {/* Sign Out */}
        <DropdownMenuGroup>
          <DropdownMenuItem
            className="cursor-pointer gap-2.5 rounded-xl px-2.5 py-2 text-[13px]"
            onClick={() => {
              authClient.signOut({
                fetchOptions: {
                  onSuccess: () => window.location.replace("/"),
                },
              });
            }}
            variant="destructive"
          >
            <span aria-hidden="true" className="i-hugeicons-logout-01 size-4" />
            <span>Sign out</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
