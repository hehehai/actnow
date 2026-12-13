import {
  normalizeLandingPath,
  REFERRAL_CODE_REGEX,
} from "@actnow/common/referral";
import {
  count,
  desc,
  eq,
  ilike,
  or,
  recordEventLog,
  type SQL,
  sql,
} from "@actnow/db";
import {
  REFERRAL_LINK_STATUSES,
  referralAttributions,
  referralClicks,
  referralLinks,
} from "@actnow/db/schema/referrals";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { adminProcedure } from "../../index";
import { combineFilters, handleDbError } from "../../lib/utils";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const referralLinkInputSchema = z.object({
  code: z.string().trim().toLowerCase().regex(REFERRAL_CODE_REGEX),
  partnerName: z.string().trim().min(1).max(120),
  country: z.string().trim().min(2).max(10).toUpperCase().default("US"),
  platform: z.string().trim().min(1).max(32).toLowerCase().default("youtube"),
  contactInfo: optionalText(240),
  landingPath: z
    .string()
    .max(200)
    .default("/")
    .transform((raw, ctx) => {
      const path = normalizeLandingPath(raw);
      if (!path) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a local page path, such as /prices.",
        });
        return z.NEVER;
      }
      return path;
    }),
  commissionRateBps: z.number().int().min(0).max(10000).default(2000),
  promoCode: optionalText(64),
  status: z.enum(REFERRAL_LINK_STATUSES).default("active"),
  notes: optionalText(1000),
});

export const referralPanelRouter = {
  list: adminProcedure
    .input(
      z
        .object({
          search: z.string().optional(),
          country: z.string().optional(),
          platform: z.string().optional(),
          status: z.enum(["all", "active", "paused"]).optional().default("all"),
        })
        .optional()
    )
    .handler(async ({ input, context }) => {
      const { db } = context;
      const search = input?.search?.trim();
      const country = input?.country?.trim();
      const platform = input?.platform?.trim();
      const status = input?.status ?? "all";

      const conditions: Array<SQL | undefined> = [];
      if (status !== "all") {
        conditions.push(eq(referralLinks.status, status));
      }
      if (country && country !== "ALL") {
        conditions.push(eq(referralLinks.country, country));
      }
      if (platform && platform !== "ALL") {
        conditions.push(eq(referralLinks.platform, platform));
      }
      if (search) {
        const pattern = `%${search}%`;
        conditions.push(
          or(
            ilike(referralLinks.partnerName, pattern),
            ilike(referralLinks.code, pattern),
            ilike(referralLinks.contactInfo, pattern),
            ilike(referralLinks.promoCode, pattern),
            ilike(referralLinks.notes, pattern)
          )
        );
      }

      const whereClause = combineFilters(conditions);

      const links = await db
        .select()
        .from(referralLinks)
        .where(whereClause)
        .orderBy(desc(referralLinks.createdAt));

      const [clickRows, attributionRows] = await Promise.all([
        db
          .select({
            linkId: referralClicks.linkId,
            clicks: count(),
          })
          .from(referralClicks)
          .groupBy(referralClicks.linkId),
        db
          .select({
            linkId: referralAttributions.linkId,
            signups: count(),
            paidConversions: sql<number>`coalesce(sum(case when ${referralAttributions.convertedAt} is not null or ${referralAttributions.totalRevenueCents} > 0 then 1 else 0 end), 0)`,
            totalRevenueCents: sql<number>`coalesce(sum(${referralAttributions.totalRevenueCents}), 0)`,
            commissionCents: sql<number>`coalesce(sum(${referralAttributions.commissionCents}), 0)`,
          })
          .from(referralAttributions)
          .groupBy(referralAttributions.linkId),
      ]);

      // Group by immutable link ID only. Reusing a deleted code must never
      // give a new partner the previous partner's referrals or revenue.
      const clicksByLinkId = new Map(
        clickRows.map((row) => [row.linkId, row.clicks])
      );
      const attrByLinkId = new Map(
        attributionRows.map((row) => [row.linkId, row])
      );

      let activeLinks = 0;
      let totalClicks = 0;
      let totalSignups = 0;
      let totalPaidConversions = 0;
      let totalRevenueCents = 0;
      let totalCommissionCents = 0;

      const items = links.map((link) => {
        const clicks = clicksByLinkId.get(link.id) ?? 0;
        const byId = attrByLinkId.get(link.id);
        const signups = byId?.signups ?? 0;
        const paidConversions = byId?.paidConversions ?? 0;
        const revenueCents = byId?.totalRevenueCents ?? 0;
        const commissionCents = byId?.commissionCents ?? 0;
        const conversionRatePct =
          clicks > 0
            ? Number(((paidConversions / clicks) * 100).toFixed(2))
            : 0;
        const signupRatePct =
          clicks > 0 ? Number(((signups / clicks) * 100).toFixed(1)) : 0;

        if (link.status === "active") activeLinks += 1;
        totalClicks += clicks;
        totalSignups += signups;
        totalPaidConversions += paidConversions;
        totalRevenueCents += revenueCents;
        totalCommissionCents += commissionCents;

        return {
          ...link,
          clicks,
          signups,
          paidConversions,
          conversionRatePct,
          signupRatePct,
          totalRevenueCents: revenueCents,
          commissionCents,
        };
      });

      return {
        items,
        summary: {
          activeLinks,
          totalLinks: items.length,
          totalClicks,
          totalSignups,
          totalPaidConversions,
          totalRevenueCents,
          totalCommissionCents,
        },
      };
    }),

  create: adminProcedure
    .input(referralLinkInputSchema)
    .handler(async ({ input, context }) => {
      const { db } = context;
      const [created] = await db
        .insert(referralLinks)
        .values({ ...input, id: crypto.randomUUID() })
        .returning()
        .catch(handleDbError);
      if (!created) throw new ORPCError("INTERNAL_SERVER_ERROR");

      await recordEventLog(db, {
        eventType: "ADMIN_ACTION",
        source: "panel",
        severity: "info",
        userId: context.session.user.id,
        targetType: "referral_link",
        targetId: created.id,
        summary: `Created referral link /r/${created.code} (${created.partnerName})`,
      });

      return created;
    }),

  update: adminProcedure
    .input(
      referralLinkInputSchema.extend({
        id: z.string().min(1),
      })
    )
    .handler(async ({ input, context }) => {
      const { db } = context;

      const { id, ...changes } = input;
      const [updated] = await db
        .update(referralLinks)
        .set({ ...changes, updatedAt: new Date() })
        .where(eq(referralLinks.id, id))
        .returning()
        .catch(handleDbError);
      if (!updated)
        throw new ORPCError("NOT_FOUND", {
          message: "Referral link not found.",
        });

      await recordEventLog(db, {
        eventType: "ADMIN_ACTION",
        source: "panel",
        severity: "info",
        userId: context.session.user.id,
        targetType: "referral_link",
        targetId: input.id,
        summary: `Updated referral link /r/${updated.code} (${updated.partnerName})`,
      });

      return updated;
    }),

  toggleStatus: adminProcedure
    .input(
      z.object({
        id: z.string().min(1),
        status: z.enum(REFERRAL_LINK_STATUSES),
      })
    )
    .handler(async ({ input, context }) => {
      const { db } = context;
      const [updated] = await db
        .update(referralLinks)
        .set({
          status: input.status,
          updatedAt: new Date(),
        })
        .where(eq(referralLinks.id, input.id))
        .returning();
      if (!updated)
        throw new ORPCError("NOT_FOUND", {
          message: "Referral link not found.",
        });

      await recordEventLog(db, {
        eventType: "ADMIN_ACTION",
        source: "panel",
        severity: "info",
        userId: context.session.user.id,
        targetType: "referral_link",
        targetId: input.id,
        summary: `${input.status === "active" ? "Activated" : "Paused"} referral link /r/${updated.code}`,
      });

      return updated;
    }),

  delete: adminProcedure
    .input(z.object({ id: z.string().min(1) }))
    .handler(async ({ input, context }) => {
      const { db } = context;
      const [existing] = await db
        .delete(referralLinks)
        .where(eq(referralLinks.id, input.id))
        .returning();
      if (!existing)
        throw new ORPCError("NOT_FOUND", {
          message: "Referral link not found.",
        });

      await recordEventLog(db, {
        eventType: "ADMIN_ACTION",
        source: "panel",
        severity: "warning",
        userId: context.session.user.id,
        targetType: "referral_link",
        targetId: input.id,
        summary: `Deleted referral link /r/${existing.code} (${existing.partnerName})`,
      });

      return { success: true };
    }),
};
