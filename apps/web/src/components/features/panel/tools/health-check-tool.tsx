import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatDateTime } from "@/lib/formatters";
import { client, orpc } from "@/lib/orpc";
import { SOURCE_LABELS } from "../logs/constants";

export function HealthCheckTool() {
  const queryClient = useQueryClient();
  const check = useMutation({
    mutationFn: () => client.panel.tools.runHealthCheck(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: orpc.panel.logs.key() });
      void queryClient.invalidateQueries({ queryKey: orpc.panel.stat.key() });
    },
  });
  const result = check.data;
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle>Content and event health</CardTitle>
          <CardDescription>
            Check published posts for missing titles or descriptions and review
            errors from the last 24 hours.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <Button onClick={() => check.mutate()} disabled={check.isPending}>
            {check.isPending ? "Checking…" : "Run check"}
          </Button>
          {check.isError && (
            <span role="alert">Unable to run the check. Please try again.</span>
          )}
          {result && (
            <span className="text-muted-foreground">
              Checked {formatDateTime(result.checkedAt)}
            </span>
          )}
        </CardContent>
      </Card>
      {result && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Post metadata</CardTitle>
              <CardDescription>
                {result.content.missing} of {result.content.published} published
                posts need attention.
                {result.content.missing > 20
                  ? " Showing the 20 most recent."
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {result.missingPosts.map((post) => (
                <div className="truncate" key={post.id}>
                  {post.title.trim() || `Untitled post · ${post.id}`}
                </div>
              ))}
              <Link
                className="underline"
                to="/panel/posts"
                search={{
                  search: "",
                  status: "published",
                  sortBy: "publishedAt",
                  sortOrder: "desc",
                  page: 1,
                }}
              >
                Manage published posts
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Errors by source</CardTitle>
              <CardDescription>
                {result.errors24h} errors in the last 24 hours
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              {result.errorsBySource.map((row) => (
                <div className="flex justify-between" key={row.source}>
                  <span>{SOURCE_LABELS[row.source]}</span>
                  <strong>{row.errors}</strong>
                </div>
              ))}
              <Link
                className="underline"
                to="/panel/logs"
                search={{
                  severity: "error",
                  rangeFrom: new Date(result.checkedAt.getTime() - 86_400_000),
                  rangeTo: result.checkedAt,
                }}
              >
                View error logs
              </Link>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
