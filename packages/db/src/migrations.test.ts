import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { it } from "node:test";

it("preserves login history and only carries over bounded active legacy subscriptions", (t) => {
  const db = new DatabaseSync(":memory:");
  t.after(() => db.close());
  const apply = (file: string) =>
    db.exec(
      readFileSync(new URL(`./migrations/${file}.sql`, import.meta.url), "utf8")
    );
  apply("0000_brainy_thaddeus_ross");
  apply("0001_post_content_model");
  const periodEnd = Date.now() + 86_400_000;
  const add =
    db.prepare(`INSERT INTO user (id, name, email, polar_customer_id, subscription_plan, subscription_status, subscription_current_period_end)
    VALUES (?, 'Example', ?, ?, 'PRO_PLUS', ?, ?)`);
  add.run("paid", "a@example.com", "old_1", "ACTIVE", periodEnd);
  add.run("missing", "b@example.com", "old_2", "ACTIVE", null);
  add.run("ended", "c@example.com", "old_3", "CANCELED", periodEnd);
  add.run(
    "expired",
    "d@example.com",
    "old_4",
    "TRIALING",
    Date.now() - 86_400_000
  );
  db.exec(`INSERT INTO session (id, token, user_id, created_at, expires_at, ip_address, impersonated_by) VALUES
    ('s1', 'one', 'paid', 1000, 3000, '192.0.2.1', NULL),
    ('s2', 'two', 'paid', 2000, 3000, '192.0.2.2', 'operator')`);
  apply("0002_template_platform");
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(
    db.prepare("SELECT count(*) AS n FROM legacy_subscription_archive").get()
      ?.n,
    4
  );
  assert.equal(
    db
      .prepare(
        "SELECT count(*) AS n FROM user WHERE subscription_plan = 'FREE'"
      )
      .get()?.n,
    3
  );
  const account = db.prepare("SELECT * FROM user WHERE id='paid'").get();
  assert.equal(account?.stripe_customer_id, null);
  assert.equal(account?.subscription_provider, "manual");
  assert.equal(account?.last_login_ip, "192.0.2.1");
  const grants = db.prepare("SELECT * FROM billing_subscription").all();
  assert.equal(grants.length, 1);
  assert.equal(grants[0]?.external_subscription_id, "manual_paid");
  assert.equal(grants[0]?.current_period_end, periodEnd);
});
