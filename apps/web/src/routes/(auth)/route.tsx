import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AuthLayout } from "@/components/features/app/auth/auth-layout";
import { getAuthProviders } from "@/functions/get-auth-providers";

export const Route = createFileRoute("/(auth)")({
  loader: () => getAuthProviders(),
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  );
}
