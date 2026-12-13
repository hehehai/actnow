import { site } from "@actnow/common";
import { normalizeLandingPath } from "@actnow/common/referral";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { NavMainHeader } from "@/components/features/panel/layout/nav-main-header";
import { confirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useCopy } from "@/hooks/use-copy";
import { orpc } from "@/lib/orpc";
import { createPageMeta } from "@/lib/seo";
import { cn } from "@/lib/utils";

const PUBLIC_ORIGIN = site.url;
const COUNTRY_FORM_OPTIONS = [
  { value: "US", label: "United States" },
  { value: "CA", label: "Canada" },
  { value: "GB", label: "United Kingdom" },
  { value: "AU", label: "Australia" },
  { value: "BR", label: "Brazil" },
  { value: "JP", label: "Japan" },
  { value: "KR", label: "South Korea" },
  { value: "ES", label: "Spain" },
  { value: "CN", label: "China" },
  { value: "OTHER", label: "Other" },
];
const COUNTRY_OPTIONS = [
  { value: "ALL", label: "All countries" },
  ...COUNTRY_FORM_OPTIONS,
];
const PLATFORM_FORM_OPTIONS = [
  { value: "youtube", label: "YouTube" },
  { value: "tiktok", label: "TikTok" },
  { value: "instagram", label: "Instagram" },
  { value: "x", label: "X" },
  { value: "blog", label: "Blog" },
  { value: "other", label: "Other" },
];
const PLATFORM_OPTIONS = [
  { value: "ALL", label: "All platforms" },
  ...PLATFORM_FORM_OPTIONS,
];
const PLATFORM_LABELS = new Map(
  PLATFORM_FORM_OPTIONS.map(({ value, label }) => [value, label])
);
const LANDING_PATH_PRESETS = [
  { path: "/", label: "Home" },
  { path: "/prices", label: "Pricing" },
  { path: "/about", label: "About" },
];

const searchSchema = z.object({
  search: z.string().optional().default("").catch(""),
  country: z.string().optional().default("ALL").catch("ALL"),
  platform: z.string().optional().default("ALL").catch("ALL"),
});

type SearchParams = z.infer<typeof searchSchema>;

const referralsMeta = createPageMeta({
  title: "Referrals",
  description: "Manage partner links, conversions and commissions.",
  url: "/panel/referrals",
  noIndex: true,
});

export const Route = createFileRoute("/(admin)/panel/referrals")({
  component: PanelReferralsPage,
  validateSearch: searchSchema,
  head: () => ({
    meta: referralsMeta.meta,
    links: referralsMeta.links,
  }),
});

interface ReferralFormState {
  id?: string;
  partnerName: string;
  code: string;
  country: string;
  platform: string;
  contactInfo: string;
  landingPath: string;
  commissionPct: string;
  promoCode: string;
  status: "active" | "paused";
  notes: string;
}

const EMPTY_FORM: ReferralFormState = {
  partnerName: "",
  code: "",
  country: "US",
  platform: "youtube",
  contactInfo: "",
  landingPath: "/",
  commissionPct: "20",
  promoCode: "",
  status: "active",
  notes: "",
};

function slugifyReferralCode(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-_]+|[-_]+$/g, "")
    .slice(0, 48);
}

function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  // Do not execute spreadsheet formulas from user-entered partner details.
  const str = /^\s*[=+@-]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function PanelReferralsPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { copy: copyText } = useCopy();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<ReferralFormState>(EMPTY_FORM);
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const updateSearch = (updates: Partial<SearchParams>) => {
    navigate({
      search: (prev: SearchParams) => ({
        ...prev,
        ...updates,
      }),
    });
  };

  const listQuery = useQuery(
    orpc.panel.referral.list.queryOptions({
      input: {
        search: search.search || undefined,
        country: search.country === "ALL" ? undefined : search.country,
        platform: search.platform === "ALL" ? undefined : search.platform,
        status: "all",
      },
    })
  );

  const invalidate = () => {
    void queryClient.invalidateQueries({
      queryKey: orpc.panel.referral.list.key(),
    });
  };

  const createMutation = useMutation(
    orpc.panel.referral.create.mutationOptions({
      onSuccess: (created) => {
        toast.success(`Created /r/${created.code}`);
        setDialogOpen(false);
        invalidate();
      },
    })
  );
  const updateMutation = useMutation(
    orpc.panel.referral.update.mutationOptions({
      onSuccess: (updated) => {
        toast.success(`Updated /r/${updated.code}`);
        setDialogOpen(false);
        invalidate();
      },
    })
  );
  const toggleStatusMutation = useMutation(
    orpc.panel.referral.toggleStatus.mutationOptions({
      onSuccess: (updated) => {
        toast.success(
          updated.status === "active" ? "Link activated" : "Link paused"
        );
        invalidate();
      },
    })
  );
  const deleteMutation = useMutation(
    orpc.panel.referral.delete.mutationOptions({
      onSuccess: () => {
        toast.success("Referral link deleted");
        invalidate();
      },
    })
  );

  const items = listQuery.data?.items ?? [];
  const summary = listQuery.data?.summary ?? {
    activeLinks: 0,
    totalLinks: 0,
    totalClicks: 0,
    totalSignups: 0,
    totalPaidConversions: 0,
    totalRevenueCents: 0,
    totalCommissionCents: 0,
  };

  const openCreateDialog = () => {
    setForm(EMPTY_FORM);
    setCodeManuallyEdited(false);
    setDialogOpen(true);
  };

  const openEditDialog = (item: (typeof items)[number]) => {
    setForm({
      id: item.id,
      partnerName: item.partnerName,
      code: item.code,
      country: item.country,
      platform: item.platform,
      contactInfo: item.contactInfo ?? "",
      landingPath: item.landingPath,
      commissionPct: String(Number((item.commissionRateBps / 100).toFixed(2))),
      promoCode: item.promoCode ?? "",
      status: item.status,
      notes: item.notes ?? "",
    });
    setCodeManuallyEdited(true);
    setDialogOpen(true);
  };

  const handleCopyShortLink = async (id: string, code: string) => {
    const shortUrl = `${PUBLIC_ORIGIN}/r/${code}`;
    const ok = await copyText(shortUrl);
    if (ok) {
      setCopiedId(id);
      toast.success(`Copied: ${shortUrl}`);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 1600);
    } else {
      toast.error(`Copy this link manually: ${shortUrl}`);
    }
  };

  const handleDelete = (item: (typeof items)[number]) => {
    confirmDialog.openWithPayload({
      title: "Delete referral link",
      description: (
        <>
          Delete the link for <strong>{item.partnerName}</strong> (
          <code className="font-mono">/r/{item.code}</code>
          )? This removes its clicks. Past attributions and revenue remain in
          the database.
        </>
      ),
      confirmText: "Delete link",
      variant: "destructive",
      onConfirm: async () => {
        await deleteMutation.mutateAsync({ id: item.id });
      },
    });
  };

  const handleExportCsv = () => {
    if (items.length === 0) {
      toast.info("No referrals to export");
      return;
    }

    const headers = [
      "Partner",
      "Short code",
      "Short link",
      "Landing page",
      "Country",
      "Platform",
      "Contact",
      "Promo code",
      "Status",
      "Commission (%)",
      "Clicks",
      "Referred users",
      "Paid users",
      "Paid conversion (%)",
      "Revenue (USD)",
      "Commission (USD)",
      "Notes",
    ];

    const rows = items.map((item) => [
      item.partnerName,
      item.code,
      `${PUBLIC_ORIGIN}/r/${item.code}`,
      item.landingPath,
      item.country,
      PLATFORM_LABELS.get(item.platform) ?? item.platform,
      item.contactInfo ?? "",
      item.promoCode ?? "",
      item.status === "active" ? "Active" : "Paused",
      (item.commissionRateBps / 100).toFixed(2),
      item.clicks,
      item.signups,
      item.paidConversions,
      item.conversionRatePct.toFixed(2),
      (item.totalRevenueCents / 100).toFixed(2),
      (item.commissionCents / 100).toFixed(2),
      item.notes ?? "",
    ]);

    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r) => r.map(escapeCsvCell).join(",")),
    ];
    const bom = "\uFEFF";
    const blob = new Blob([bom + csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `actnow-referrals-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success(`Exported ${items.length} referral links`);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedCode = slugifyReferralCode(form.code);
    if (!form.partnerName.trim()) {
      toast.error("Enter a partner name");
      return;
    }
    if (normalizedCode.length < 2) {
      toast.error("Enter at least two characters for the short code");
      return;
    }

    if (!normalizeLandingPath(form.landingPath)) {
      toast.error("Enter a local page path, such as /prices.");
      return;
    }
    const pct = Number.parseFloat(form.commissionPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
      toast.error("Commission must be between 0% and 100%");
      return;
    }

    const payload = {
      code: normalizedCode,
      partnerName: form.partnerName.trim(),
      country: form.country,
      platform: form.platform,
      contactInfo: form.contactInfo.trim() || null,
      landingPath: form.landingPath.trim() || "/",
      commissionRateBps: Math.round(pct * 100),
      promoCode: form.promoCode.trim() || null,
      status: form.status,
      notes: form.notes.trim() || null,
    };

    if (form.id) {
      updateMutation.mutate({ ...payload, id: form.id });
    } else {
      createMutation.mutate(payload);
    }
  };

  const isSaving = createMutation.isPending || updateMutation.isPending;
  const previewSlug = slugifyReferralCode(form.code) || "your-slug";

  const kpiCards = [
    {
      title: "Active links",
      value: `${summary.activeLinks}`,
      sub: `${summary.totalLinks} total links`,
      icon: "i-hugeicons-link-02",
    },
    {
      title: "Clicks",
      value: summary.totalClicks.toLocaleString("en-US"),
      sub: "All short link visits",
      icon: "i-hugeicons-cursor-01",
    },
    {
      title: "Referred users",
      value: summary.totalSignups.toLocaleString("en-US"),
      sub:
        summary.totalClicks > 0
          ? `Referral rate ${((summary.totalSignups / summary.totalClicks) * 100).toFixed(1)}%`
          : "30-day first touch",
      icon: "i-hugeicons-user-add-01",
    },
    {
      title: "Paid users",
      value: summary.totalPaidConversions.toLocaleString("en-US"),
      sub:
        summary.totalSignups > 0
          ? `Paid share ${((summary.totalPaidConversions / summary.totalSignups) * 100).toFixed(1)}%`
          : "From referred users",
      icon: "i-hugeicons-chart-increase",
    },
    {
      title: "Revenue (USD)",
      value: formatUsd(summary.totalRevenueCents),
      sub: "Payments and renewals",
      icon: "i-hugeicons-dollar-circle",
    },
    {
      title: "Commission (USD)",
      value: formatUsd(summary.totalCommissionCents),
      sub: "Estimated total",
      icon: "i-hugeicons-money-bag-02",
    },
  ];

  return (
    <div className="w-full min-w-0">
      <NavMainHeader
        className="justify-between"
        left={
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-semibold text-xl tracking-[-0.03em]">
              Referrals
            </h1>
            <Badge variant="secondary">30-day first touch</Badge>
          </div>
        }
        right={
          <div className="flex items-center gap-2">
            <Button onClick={handleExportCsv} size="sm" variant="outline">
              <span className="i-hugeicons-download-01 size-4" />
              Export CSV
            </Button>
            <Button onClick={openCreateDialog} size="sm">
              <span className="i-hugeicons-add-01 size-4" />
              New link
            </Button>
          </div>
        }
      />

      <div className="space-y-5 p-4">
        {/* 6 KPI Cards */}
        {listQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Card key={idx}>
                <CardHeader className="pb-2">
                  <Skeleton className="h-4 w-24" />
                </CardHeader>
                <CardContent>
                  <Skeleton className="h-8 w-20" />
                  <Skeleton className="mt-2 h-3.5 w-28" />
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
            {kpiCards.map((kpi) => (
              <Card key={kpi.title}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="font-medium text-muted-foreground text-xs">
                    {kpi.title}
                  </CardTitle>
                  <span
                    aria-hidden="true"
                    className={cn(kpi.icon, "size-4 text-muted-foreground")}
                  />
                </CardHeader>
                <CardContent>
                  <div className="font-semibold text-2xl tabular-nums tracking-tight">
                    {kpi.value}
                  </div>
                  <p className="mt-1 text-muted-foreground text-xs">
                    {kpi.sub}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        {/* Filter Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <div className="relative w-full max-w-xs">
              <span
                aria-hidden="true"
                className="i-hugeicons-search-01 pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                aria-label="Search referrals"
                className="pl-8.5"
                onChange={(e) => updateSearch({ search: e.target.value })}
                placeholder="Search partners, codes or notes…"
                value={search.search}
              />
            </div>

            <Select
              onValueChange={(val) => updateSearch({ country: val ?? "ALL" })}
              value={search.country}
            >
              <SelectTrigger aria-label="Filter by country" className="w-36">
                <SelectValue>
                  {COUNTRY_OPTIONS.find((c) => c.value === search.country)
                    ?.label ?? "All countries"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {COUNTRY_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              onValueChange={(val) => updateSearch({ platform: val ?? "ALL" })}
              value={search.platform}
            >
              <SelectTrigger aria-label="Filter by platform" className="w-36">
                <SelectValue>
                  {PLATFORM_OPTIONS.find((p) => p.value === search.platform)
                    ?.label ?? "All platforms"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {PLATFORM_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {(search.search ||
              search.country !== "ALL" ||
              search.platform !== "ALL") && (
              <Button
                onClick={() =>
                  updateSearch({ search: "", country: "ALL", platform: "ALL" })
                }
                size="sm"
                variant="ghost"
              >
                Clear filters
              </Button>
            )}
          </div>

          <span className="text-muted-foreground text-xs">
            Links: {items.length}
          </span>
        </div>

        {/* Attribution Table */}
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table
            aria-label="Referral links"
            className="w-full text-left text-sm"
          >
            <thead className="border-b bg-muted/40 text-muted-foreground text-xs">
              <tr>
                <th className="px-4 py-3 font-medium">Partner</th>
                <th className="px-3 py-3 font-medium">Short link</th>
                <th className="px-3 py-3 font-medium">Market</th>
                <th className="px-3 py-3 font-medium">Contact</th>
                <th className="px-3 py-3 font-medium">Clicks / Users / Paid</th>
                <th className="px-3 py-3 font-medium">Revenue / Commission</th>
                <th className="px-3 py-3 font-medium">Status</th>
                <th className="px-4 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {listQuery.isLoading ? (
                <tr>
                  <td className="px-4 py-12 text-center" colSpan={8}>
                    <div className="inline-flex items-center gap-2 text-muted-foreground text-sm">
                      <Spinner className="size-4" />
                      Loading referrals…
                    </div>
                  </td>
                </tr>
              ) : listQuery.isError ? (
                <tr>
                  <td className="px-4 py-14 text-center" colSpan={8}>
                    Could not load referrals.{" "}
                    <Button
                      variant="link"
                      onClick={() => void listQuery.refetch()}
                    >
                      Try again
                    </Button>
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td className="px-4 py-14 text-center" colSpan={8}>
                    <p className="text-muted-foreground text-sm">
                      {search.search ||
                      search.country !== "ALL" ||
                      search.platform !== "ALL"
                        ? "No links match these filters."
                        : "Create a referral link to start tracking partner traffic and revenue."}
                    </p>
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const isActive = item.status === "active";
                  const commissionPct = Number(
                    (item.commissionRateBps / 100).toFixed(2)
                  );
                  const isCopied = copiedId === item.id;

                  return (
                    <tr
                      className="transition-colors hover:bg-muted/30"
                      key={item.id}
                    >
                      <td className="max-w-[220px] px-4 py-3.5 align-top">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">
                            {item.partnerName}
                          </span>
                          {item.promoCode ? (
                            <Badge
                              className="font-mono text-[10px]"
                              variant="outline"
                            >
                              Code: {item.promoCode}
                            </Badge>
                          ) : null}
                        </div>
                        {item.notes ? (
                          <p className="mt-1 line-clamp-2 text-muted-foreground text-xs">
                            {item.notes}
                          </p>
                        ) : null}
                      </td>

                      <td className="max-w-xs break-words px-3 py-3.5 align-top">
                        <div className="flex items-center gap-1.5">
                          <code className="rounded bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
                            /r/{item.code}
                          </code>
                          <Button
                            onClick={() =>
                              void handleCopyShortLink(item.id, item.code)
                            }
                            size="xs"
                            title={`Copy ${PUBLIC_ORIGIN}/r/${item.code}`}
                            variant="outline"
                          >
                            <span
                              className={cn(
                                "size-3.5",
                                isCopied
                                  ? "i-hugeicons-checkmark-circle-02 text-emerald-600"
                                  : "i-hugeicons-copy-01"
                              )}
                            />
                            {isCopied ? "Copied" : "Copy"}
                          </Button>
                        </div>
                        <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                          Landing page: {item.landingPath}
                        </p>
                      </td>

                      <td
                        aria-label={`${item.country}, ${item.platform}`}
                        className="whitespace-nowrap px-3 py-3.5 align-top"
                      >
                        <div className="flex items-center gap-1.5">
                          <Badge variant="secondary">{item.country}</Badge>
                          <Badge variant="outline">
                            {PLATFORM_LABELS.get(item.platform) ??
                              item.platform}
                          </Badge>
                        </div>
                      </td>

                      <td className="max-w-[160px] px-3 py-3.5 align-top text-xs text-muted-foreground">
                        <span className="break-all">
                          {item.contactInfo || "—"}
                        </span>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        <div className="flex items-center gap-2 font-medium text-xs tabular-nums">
                          <span title="Clicks">{item.clicks}</span>
                          <span className="text-muted-foreground">/</span>
                          <span title="Referred users">{item.signups}</span>
                          <span className="text-muted-foreground">/</span>
                          <span
                            className="text-emerald-700 dark:text-emerald-400"
                            title="Paid users"
                          >
                            {item.paidConversions}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                          Paid {item.conversionRatePct.toFixed(2)}%
                          {item.clicks > 0
                            ? ` · Referral rate ${item.signupRatePct.toFixed(1)}%`
                            : ""}
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        <div className="font-semibold text-sm tabular-nums">
                          {formatUsd(item.totalRevenueCents)}
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                          Commission{" "}
                          <span className="font-medium text-foreground">
                            {formatUsd(item.commissionCents)}
                          </span>{" "}
                          ({commissionPct}%)
                        </p>
                      </td>

                      <td className="whitespace-nowrap px-3 py-3.5 align-top">
                        <div className="flex items-center gap-2">
                          <Switch
                            aria-label={`Activate /r/${item.code}`}
                            checked={isActive}
                            disabled={toggleStatusMutation.isPending}
                            onCheckedChange={(checked) =>
                              toggleStatusMutation.mutate({
                                id: item.id,
                                status: checked ? "active" : "paused",
                              })
                            }
                            size="sm"
                          />
                          <Badge variant={isActive ? "default" : "outline"}>
                            {isActive ? "Active" : "Paused"}
                          </Badge>
                        </div>
                      </td>

                      <td
                        aria-label={`Manage /r/${item.code}`}
                        className="whitespace-nowrap px-4 py-3.5 text-right align-top"
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            onClick={() => openEditDialog(item)}
                            size="xs"
                            variant="outline"
                          >
                            Edit
                          </Button>
                          <Button
                            onClick={() => handleDelete(item)}
                            size="xs"
                            variant="destructive"
                          >
                            Delete
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Dialog */}
      <Dialog onOpenChange={setDialogOpen} open={dialogOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {form.id ? "Edit referral link" : "New referral link"}
            </DialogTitle>
            <DialogDescription>
              The first active referral link a visitor follows gets credit if
              they sign in within 30 days.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSubmitForm}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ref-partner-name">Partner name *</Label>
                <Input
                  id="ref-partner-name"
                  maxLength={120}
                  onChange={(e) => {
                    const nextName = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      partnerName: nextName,
                      code:
                        !prev.id && !codeManuallyEdited
                          ? slugifyReferralCode(nextName)
                          : prev.code,
                    }));
                  }}
                  placeholder="Alex Studio"
                  required
                  value={form.partnerName}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ref-code">Short code *</Label>
                <Input
                  className="font-mono"
                  id="ref-code"
                  maxLength={48}
                  onChange={(e) => {
                    setCodeManuallyEdited(true);
                    setForm((prev) => ({
                      ...prev,
                      code: e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9_-]/g, ""),
                    }));
                  }}
                  placeholder="alex-studio"
                  required
                  value={form.code}
                />
                <p className="truncate font-mono text-[11px] text-muted-foreground">
                  Preview: {PUBLIC_ORIGIN}/r/{previewSlug}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="ref-country">Country / region</Label>
                <Select
                  onValueChange={(val) =>
                    setForm((prev) => ({ ...prev, country: val ?? "US" }))
                  }
                  value={form.country}
                >
                  <SelectTrigger id="ref-country" className="w-full">
                    <SelectValue>
                      {COUNTRY_FORM_OPTIONS.find(
                        (c) => c.value === form.country
                      )?.label ?? form.country}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRY_FORM_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ref-platform">Platform</Label>
                <Select
                  onValueChange={(val) =>
                    setForm((prev) => ({ ...prev, platform: val ?? "youtube" }))
                  }
                  value={form.platform}
                >
                  <SelectTrigger id="ref-platform" className="w-full">
                    <SelectValue>
                      {PLATFORM_FORM_OPTIONS.find(
                        (p) => p.value === form.platform
                      )?.label ?? form.platform}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {PLATFORM_FORM_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ref-commission">Commission (%)</Label>
                <Input
                  id="ref-commission"
                  max="100"
                  min="0"
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      commissionPct: e.target.value,
                    }))
                  }
                  required
                  step="0.01"
                  type="number"
                  value={form.commissionPct}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ref-landing-path">Landing page path</Label>
              <Input
                className="font-mono"
                id="ref-landing-path"
                maxLength={200}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, landingPath: e.target.value }))
                }
                placeholder="/"
                value={form.landingPath}
              />
              <div className="flex flex-wrap gap-1.5 pt-1">
                {LANDING_PATH_PRESETS.map((preset) => (
                  <button
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] transition",
                      form.landingPath === preset.path
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
                    )}
                    key={preset.path}
                    onClick={() =>
                      setForm((prev) => ({ ...prev, landingPath: preset.path }))
                    }
                    type="button"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ref-contact">Contact (optional)</Label>
                <Input
                  id="ref-contact"
                  maxLength={240}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      contactInfo: e.target.value,
                    }))
                  }
                  placeholder="Email address or handle"
                  value={form.contactInfo}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="ref-promo">Promo code (optional)</Label>
                <Input
                  className="font-mono uppercase"
                  id="ref-promo"
                  maxLength={64}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, promoCode: e.target.value }))
                  }
                  placeholder="ALEX20"
                  value={form.promoCode}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="ref-notes">Notes (optional)</Label>
              <Textarea
                id="ref-notes"
                maxLength={1000}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, notes: e.target.value }))
                }
                placeholder="Campaign dates, links and payout details…"
                rows={3}
                value={form.notes}
              />
            </div>

            <DialogFooter>
              <Button
                disabled={isSaving}
                onClick={() => setDialogOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button disabled={isSaving} type="submit">
                {isSaving ? <Spinner className="size-4" /> : null}
                {form.id ? "Save changes" : "Create link"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
