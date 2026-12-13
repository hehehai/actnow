import {
  and,
  count,
  desc,
  eq,
  gte,
  isNull,
  recordEventLog,
  sql,
} from "@actnow/db";
import { eventLogs } from "@actnow/db/schema/events";
import { posts } from "@actnow/db/schema/posts";
import { adminProcedure } from "../../index";

export const toolsPanelRouter = {
  runHealthCheck: adminProcedure.handler(async ({ context }) => {
    const { db, session } = context;
    const checkedAt = new Date();
    const since = new Date(checkedAt.getTime() - 86_400_000);
    const published = and(
      isNull(posts.deletedAt),
      eq(posts.status, "published")
    );
    const missing = sql`trim(${posts.title}) = '' or trim(${posts.description}) = ''`;
    const [[content], missingPosts, errorsBySource] = await Promise.all([
      db
        .select({
          published: count(),
          missing: sql<number>`count(*) filter (where ${missing})`,
        })
        .from(posts)
        .where(published),
      db
        .select({ id: posts.id, title: posts.title })
        .from(posts)
        .where(and(published, sql`(${missing})`))
        .orderBy(desc(posts.publishedAt))
        .limit(20),
      db
        .select({ source: eventLogs.source, errors: count() })
        .from(eventLogs)
        .where(
          and(gte(eventLogs.createdAt, since), eq(eventLogs.severity, "error"))
        )
        .groupBy(eventLogs.source)
        .orderBy(desc(count())),
    ]);
    if (!content) throw new Error("Could not check published posts");
    const errors24h = errorsBySource.reduce(
      (total, row) => total + row.errors,
      0
    );
    await recordEventLog(db, {
      eventType: "ADMIN_ACTION",
      source: "panel",
      userId: session.user.id,
      targetType: "health_check",
      summary: `Checked ${content.published} published posts: ${content.missing} missing metadata. ${errors24h} errors in the last 24 hours.`,
      metadata: { ...content, errors24h },
    });
    return { checkedAt, content, missingPosts, errors24h, errorsBySource };
  }),
};
