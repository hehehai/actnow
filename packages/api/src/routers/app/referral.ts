import { REFERRAL_CODE_REGEX } from "@actnow/common/referral";
import { eq, sql } from "@actnow/db";
import {
  referralAttributions,
  referralLinks,
} from "@actnow/db/schema/referrals";
import { z } from "zod";
import { protectedProcedure } from "../../index";

const campaignField = z.string().trim().max(120).nullish();

export const appReferralRouter = {
  claimAttribution: protectedProcedure
    .input(
      z.object({
        code: z.string().trim().toLowerCase().regex(REFERRAL_CODE_REGEX),
        linkId: z.string().min(1).max(64),
        utmSource: campaignField,
        utmMedium: campaignField,
        utmCampaign: campaignField,
      })
    )
    .handler(async ({ input, context }) => {
      const { db, session } = context;
      const userId = session.user.id;
      // One atomic statement: a paused, deleted or re-used code cannot claim a
      // user. Concurrent claims are resolved by the unique user_id constraint.
      const inserted = await db.get<{ code: string }>(sql`
        INSERT INTO ${referralAttributions}
          (id, user_id, link_id, code, utm_source, utm_medium, utm_campaign)
        SELECT ${crypto.randomUUID()}, ${userId}, id, code,
          coalesce(${input.utmSource || null}, platform),
          ${input.utmMedium || "referral"}, coalesce(${input.utmCampaign || null}, code)
        FROM ${referralLinks}
        WHERE id = ${input.linkId} AND code = ${input.code} AND status = 'active'
        ON CONFLICT (user_id) DO NOTHING
        RETURNING code
      `);
      if (inserted) {
        return { claimed: true, alreadyAttributed: false, code: inserted.code };
      }

      const [existing] = await db
        .select({ code: referralAttributions.code })
        .from(referralAttributions)
        .where(eq(referralAttributions.userId, userId))
        .limit(1);
      return {
        claimed: false,
        alreadyAttributed: Boolean(existing),
        code: existing?.code ?? null,
      };
    }),
};
