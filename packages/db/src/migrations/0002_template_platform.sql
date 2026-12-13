CREATE TABLE `billing_payment` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `billing_subscription` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`provider` text DEFAULT 'stripe' NOT NULL,
	`external_customer_id` text,
	`external_subscription_id` text,
	`plan` text DEFAULT 'FREE' NOT NULL,
	`cycle` text,
	`status` text DEFAULT 'FREE' NOT NULL,
	`event_at` integer,
	`current_period_end` integer,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `billing_subscription_external_subscription_id_unique` ON `billing_subscription` (`external_subscription_id`);--> statement-breakpoint
CREATE INDEX `billing_sub_user_idx` ON `billing_subscription` (`user_id`);--> statement-breakpoint
CREATE TABLE `referral_attributions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`link_id` text,
	`code` text NOT NULL,
	`utm_source` text,
	`utm_medium` text,
	`utm_campaign` text,
	`attributed_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`converted_at` integer,
	`total_revenue_cents` integer DEFAULT 0 NOT NULL,
	`commission_cents` integer DEFAULT 0 NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`link_id`) REFERENCES `referral_links`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `referral_attributions_user_id_unique` ON `referral_attributions` (`user_id`);--> statement-breakpoint
CREATE INDEX `referral_attributions_code_idx` ON `referral_attributions` (`code`);--> statement-breakpoint
CREATE INDEX `referral_attributions_link_id_idx` ON `referral_attributions` (`link_id`);--> statement-breakpoint
CREATE TABLE `referral_clicks` (
	`id` text PRIMARY KEY NOT NULL,
	`link_id` text NOT NULL,
	`code` text NOT NULL,
	`ip_hash` text,
	`country` text,
	`referrer` text,
	`user_agent` text,
	`landing_url` text,
	`utm_source` text,
	`utm_medium` text,
	`utm_campaign` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	FOREIGN KEY (`link_id`) REFERENCES `referral_links`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `referral_clicks_link_id_idx` ON `referral_clicks` (`link_id`);--> statement-breakpoint
CREATE INDEX `referral_clicks_code_idx` ON `referral_clicks` (`code`);--> statement-breakpoint
CREATE INDEX `referral_clicks_created_at_idx` ON `referral_clicks` (`created_at`);--> statement-breakpoint
CREATE TABLE `referral_links` (
	`id` text PRIMARY KEY NOT NULL,
	`code` text NOT NULL,
	`partner_name` text NOT NULL,
	`country` text DEFAULT 'US' NOT NULL,
	`platform` text DEFAULT 'youtube' NOT NULL,
	`contact_info` text,
	`landing_path` text DEFAULT '/' NOT NULL,
	`commission_rate_bps` integer DEFAULT 2000 NOT NULL,
	`promo_code` text,
	`status` text DEFAULT 'active' NOT NULL,
	`notes` text,
	`created_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast((julianday('now') - 2440587.5) * 86400000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `referral_links_code_unique` ON `referral_links` (`code`);--> statement-breakpoint
CREATE INDEX `referral_links_status_idx` ON `referral_links` (`status`);--> statement-breakpoint
CREATE INDEX `referral_links_country_platform_idx` ON `referral_links` (`country`,`platform`);--> statement-breakpoint
DROP INDEX `user_polar_customer_id_unique`;--> statement-breakpoint
ALTER TABLE `user` ADD `stripe_customer_id` text;--> statement-breakpoint
ALTER TABLE `user` ADD `revenuecat_app_user_id` text;--> statement-breakpoint
ALTER TABLE `user` ADD `subscription_provider` text;--> statement-breakpoint
ALTER TABLE `user` ADD `primary_language` text DEFAULT 'en' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `last_login_at` integer;--> statement-breakpoint
ALTER TABLE `user` ADD `last_login_ip` text;--> statement-breakpoint
ALTER TABLE `user` ADD `last_login_ip_info` text;--> statement-breakpoint
ALTER TABLE `user` ADD `last_login_user_agent` text;--> statement-breakpoint
ALTER TABLE `user` ADD `last_login_provider` text;--> statement-breakpoint
CREATE UNIQUE INDEX `user_stripe_customer_id_unique` ON `user` (`stripe_customer_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `user_revenuecat_app_user_id_unique` ON `user` (`revenuecat_app_user_id`);--> statement-breakpoint
-- Retain historical identifiers for offline reconciliation only. They are NOT Stripe IDs.
CREATE TABLE `legacy_subscription_archive` (
  `user_id` text PRIMARY KEY NOT NULL REFERENCES `user`(`id`) ON DELETE CASCADE,
  `customer_id` text, `plan` text NOT NULL, `status` text NOT NULL,
  `cycle` text, `current_period_end` integer, `updated_at` integer
);--> statement-breakpoint
INSERT INTO `legacy_subscription_archive`
SELECT `id`, `polar_customer_id`, `subscription_plan`, `subscription_status`, `subscription_cycle`,
       `subscription_current_period_end`, `subscription_updated_at`
FROM `user` WHERE `polar_customer_id` IS NOT NULL OR `subscription_plan` <> 'FREE' OR `subscription_status` <> 'FREE';--> statement-breakpoint
-- Honor known remaining paid time without treating an unknown end date as lifetime access.
INSERT INTO `billing_subscription` (`id`, `user_id`, `provider`, `external_subscription_id`, `plan`, `status`, `cycle`, `current_period_end`)
SELECT 'manual_' || `user_id`, `user_id`, 'manual', 'manual_' || `user_id`, `plan`, `status`, 'manual', `current_period_end`
FROM `legacy_subscription_archive` WHERE `plan` IN ('PRO','PRO_PLUS') AND `status` IN ('ACTIVE','TRIALING')
AND `current_period_end` > unixepoch() * 1000;--> statement-breakpoint
UPDATE `user` SET `subscription_provider` = 'manual', `subscription_cycle` = 'manual'
WHERE `id` IN (SELECT `user_id` FROM `billing_subscription`);--> statement-breakpoint
UPDATE `user` SET `subscription_plan` = 'FREE', `subscription_status` = 'FREE', `subscription_cycle` = NULL,
  `subscription_current_period_end` = NULL
WHERE `subscription_provider` IS NULL AND `id` IN (SELECT `user_id` FROM `legacy_subscription_archive`);--> statement-breakpoint
ALTER TABLE `user` DROP COLUMN `polar_customer_id`;--> statement-breakpoint
ALTER TABLE `session` ADD `ip_info` text;--> statement-breakpoint
ALTER TABLE `event_logs` ADD `source` text DEFAULT 'web' NOT NULL;--> statement-breakpoint
ALTER TABLE `event_logs` ADD `severity` text DEFAULT 'info' NOT NULL;--> statement-breakpoint
ALTER TABLE `event_logs` ADD `summary` text;--> statement-breakpoint
ALTER TABLE `event_logs` ADD `ip_address` text;--> statement-breakpoint
CREATE INDEX `event_logs_severity_created_at_idx` ON `event_logs` (`severity`,`created_at`);--> statement-breakpoint
CREATE INDEX `event_logs_source_created_at_idx` ON `event_logs` (`source`,`created_at`);--> statement-breakpoint
UPDATE `user`
SET
  `last_login_at` = COALESCE(
    `last_login_at`,
    (
      SELECT MAX(`s`.`created_at`)
      FROM `session` AS `s`
      WHERE `s`.`user_id` = `user`.`id` AND `s`.`impersonated_by` IS NULL
    )
  ),
  `last_login_ip` = COALESCE(
    `last_login_ip`,
    (
      SELECT NULLIF(TRIM(`s`.`ip_address`), '')
      FROM `session` AS `s`
      WHERE `s`.`user_id` = `user`.`id` AND `s`.`impersonated_by` IS NULL
      ORDER BY `s`.`created_at` DESC
      LIMIT 1
    )
  ),
  `last_login_user_agent` = COALESCE(
    `last_login_user_agent`,
    (
      SELECT NULLIF(TRIM(`s`.`user_agent`), '')
      FROM `session` AS `s`
      WHERE `s`.`user_id` = `user`.`id` AND `s`.`impersonated_by` IS NULL
      ORDER BY `s`.`created_at` DESC
      LIMIT 1
    )
  ),
  `last_login_provider` = COALESCE(
    `last_login_provider`,
    (
      SELECT `a`.`provider_id`
      FROM `account` AS `a`
      WHERE `a`.`user_id` = `user`.`id`
      ORDER BY `a`.`updated_at` DESC, `a`.`created_at` DESC
      LIMIT 1
    )
  )
WHERE `last_login_at` IS NULL
   OR `last_login_provider` IS NULL;
