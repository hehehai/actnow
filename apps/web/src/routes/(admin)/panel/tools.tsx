import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { NavMainHeader } from "@/components/features/panel/layout/nav-main-header";
import { HealthCheckTool } from "@/components/features/panel/tools/health-check-tool";
import { R2UploadTool } from "@/components/features/panel/tools/r2-upload-tool";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { createPageMeta } from "@/lib/seo";

const toolsMeta = createPageMeta({
  title: "Admin tools",
  description:
    "Check published content and recent errors or upload media to R2.",
  url: "/panel/tools",
  noIndex: true,
});

export const Route = createFileRoute("/(admin)/panel/tools")({
  component: PanelToolsPage,
  validateSearch: z.object({
    tool: z
      .enum(["health", "upload"])
      .optional()
      .default("health")
      .catch("health"),
  }),
  head: () => ({ meta: toolsMeta.meta, links: toolsMeta.links }),
});

function PanelToolsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <div className="w-full">
      <NavMainHeader
        left={<h1 className="font-semibold text-lg tracking-tight">Tools</h1>}
      />
      <Tabs
        className="p-6"
        value={search.tool}
        onValueChange={(tool) => {
          if (tool === "health" || tool === "upload")
            void navigate({ search: { tool } });
        }}
      >
        <TabsList>
          <TabsTrigger value="health">
            <span className="i-hugeicons-stethoscope size-4" />
            Health check
          </TabsTrigger>
          <TabsTrigger value="upload">
            <span className="i-hugeicons-image-02 size-4" />
            R2 upload
          </TabsTrigger>
        </TabsList>
        <TabsContent className="mt-4" value="health">
          <HealthCheckTool />
        </TabsContent>
        <TabsContent className="mt-4" value="upload">
          <ClientOnly>
            <R2UploadTool />
          </ClientOnly>
        </TabsContent>
      </Tabs>
    </div>
  );
}
