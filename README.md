# Actnow

A TypeScript starter for a web app, an admin panel and native iOS and Android apps. All three use the same Cloudflare Worker, Better Auth accounts, oRPC API and D1 subscription records. The post feed is a replaceable example, not a requirement for your product.

[中文起步指南](README.zh-CN.md) · [Expo setup (中文)](apps/mobile/README.md) · [Billing](#billing) · [Deployment](#deployment) · [MIT license](LICENSE)

## Installation

Use Node.js 24.3+ on the Node 24 line and the pnpm version pinned in [package.json](package.json). If you use Corepack, run `corepack enable` first. Local development uses Wrangler's D1 and R2 emulators. You don't need a Cloudflare account or payment keys to try it.

### Setup

From the root of your clone or a repository created from this template:

```sh
pnpm install --frozen-lockfile
cp apps/web/.env.example apps/web/.dev.vars
openssl rand -hex 32
```

Set `BETTER_AUTH_SECRET` in `apps/web/.dev.vars` to the generated value. Keep it private. Then run:

```sh
pnpm dev:web
```

This applies local migrations and starts the app at [localhost:3002](http://localhost:3002). To try the admin panel without configuring email, run these commands **before** starting the web server:

```sh
pnpm db:migrate:local
pnpm db:seed
```

**Seeding resets local sample data.** Use [password sign-in](http://localhost:3002/signin?mode=password) with `admin@actnow.dev` / `password123`, then open [the panel](http://localhost:3002/panel). These credentials are for the local demo only. Never load demo accounts into production.

### Mobile app

Leave the Worker running. In a second terminal at the repository root:

```sh
pnpm dev:mobile
```

This starts Expo Go. The iOS simulator defaults to `http://localhost:3002`, and the Android emulator to `http://10.0.2.2:3002`. For a physical device, copy [the mobile example](apps/mobile/.env.example) to `apps/mobile/.env.local` and set `EXPO_PUBLIC_API_URL` to a reachable origin **without** `/api`. Release builds require HTTPS.

Use a native development build for OAuth callbacks and store purchases. Expo Go does not simulate a successful purchase. See the [mobile guide](apps/mobile/README.md) for device setup, local native builds and EAS profiles.

## What to try

| Entry point                           | What it does                                                                                                                     |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `/` and `/panel/posts`                | Read public posts. Admins can create drafts and publish them.                                                                    |
| `/account` and `/feedback`            | Manage profile, preferences, active sessions and feedback.                                                                       |
| `/prices` and `/account/subscription` | Compare plans, start Checkout and manage a Stripe subscription.                                                                  |
| `/panel`                              | Inspect registrations, subscribers, content, feedback, referrals and recent errors.                                              |
| `/panel/users`                        | Manage roles, bans, login history, devices and manual subscriptions. Location and network details depend on Cloudflare metadata. |
| `/panel/logs`                         | Filter the event timeline, inspect events, export CSV and remove old logs.                                                       |
| `/panel/referrals`                    | Create `/r/:code` links and track clicks, first-touch attribution, conversions and commissions.                                  |
| `/panel/tools` and `/panel/feedback`  | Check content health, upload to R2 and reply to users.                                                                           |

To verify shared access without a payment provider, sign in with a second seeded account on mobile. Grant it a time-limited plan in `/panel/users`, refresh the mobile subscription screen, then revoke it and refresh again. A manual grant or revocation requires a reason and appears in the audit log.

## Make it your own

| Workspace                              | Start here                                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [apps/web](apps/web)                   | React 19, TanStack Start, Tailwind CSS and the Worker. Replace the sample `(app)` routes; `(admin)` contains the panel and `api` contains auth, oRPC and webhooks.                     |
| [apps/mobile](apps/mobile)             | Expo SDK 58, Expo Router and React Native 0.88. Replace the home tab and paywall copy. The app includes English and Chinese UI, theme preferences and SecureStore-backed sign-in.      |
| [packages/api](packages/api/src)       | Add routes and services. Use `protectedProcedure` for signed-in users and `adminProcedure` for admins. Enforce paid access on the server.                                              |
| [packages/auth](packages/auth/src)     | Better Auth providers, Expo callbacks, session tracking and signup language.                                                                                                           |
| [packages/common](packages/common/src) | Shared schemas, [site identity](packages/common/src/site.ts), [plan benefits](packages/common/src/subscription.ts) and [store product mapping](packages/common/src/store-products.ts). |
| [packages/db](packages/db/src)         | Drizzle schema, D1 migrations, local fixtures and the event logger.                                                                                                                    |
| [packages/email](packages/email/src)   | React Email templates and Resend delivery.                                                                                                                                             |

Before publishing, replace the site URL, metadata, [sitemap host](apps/web/vite.config.ts), icons and sender address. Change the mobile name, slug, scheme, bundle ID and Android package in [app.json](apps/mobile/app.json). Match `MOBILE_APP_SCHEME` on the Worker. The web UI is English; saving a language preference does not translate it.

## Configuration

Use [apps/web/.env.example](apps/web/.env.example) for local Worker variables and [wrangler.toml](apps/web/wrangler.toml) for non-secret deployment configuration and bindings. **Never put private keys or webhook secrets in `VITE_*` or `EXPO_PUBLIC_*` variables.**

| Feature    | Configuration                                                                                                                                                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in    | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `CORS_ORIGIN`. Set the URL to the public app origin. `CORS_ORIGIN` accepts comma-separated trusted origins.                                               |
| Email      | Configure `RESEND_API_KEY` and a verified `EMAIL_USER` for OTP, magic links, verification and password recovery.                                                                                      |
| OAuth      | Configure `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`, or `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Register `/api/auth/callback/github` or `/api/auth/callback/google` on your Worker origin. |
| Mobile     | `MOBILE_APP_SCHEME` defaults to `actnow` without `://`. Configure the API origin and optional provider flags in the [mobile environment](apps/mobile/.env.example).                                   |
| Storage    | Keep the `DB` and `R2` bindings. Configure `VITE_CLOUD_FLARE_R2_URL` on the Worker for public media URLs. Local state is under `apps/web/.wrangler/state`.                                            |
| Operations | Configure `ACTNOW_EDGE_RATE_LIMITER` and `ACTNOW_AUTH_RATE_LIMITER` with unique namespace IDs per environment. Production sign-in requires the auth binding and Cloudflare client IP.                 |

Restrict panel access and choose a retention policy for IP addresses, session history and logs. Cleaning event logs does not remove last-login information from user records.

## Billing

`app.billing.getEntitlement` resolves the highest eligible plan across Stripe, RevenueCat and manual grants. Expired manual grants fall back to any other active entitlement. Clients refresh this result after checkout; a redirect or local receipt alone does not unlock paid access.

| Plan       | Example post limit | Private posts | Stripe cycles           |
| ---------- | -----------------: | ------------- | ----------------------- |
| `FREE`     |                 20 | No            | —                       |
| `PRO`      |              3,000 | Yes           | Weekly, monthly, yearly |
| `PRO_PLUS` |             10,000 | Yes           | Monthly, yearly         |

These are sample benefits. The included editor is admin-only. Replace the feature map and apply your own limits to user-facing operations before selling a plan.

### Stripe on the web

1. Enable Checkout and the Customer Portal. Configure `STRIPE_SECRET_KEY` and the recurring price IDs listed in [the Worker example](apps/web/.env.example). Stripe displays the configured amount before payment. Eligible users can select a three-day Pro trial.
2. Register `POST /api/webhooks/stripe` and set `STRIPE_WEBHOOK_SECRET`. Subscribe to `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `customer.subscription.paused`, `customer.subscription.resumed`, `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `invoice.paid`.
3. Test checkout, plan changes and cancellation in a non-production environment. A referral short link sets a 30-day first-touch cookie. Paid USD subscription invoices count once toward referral revenue and commission. The panel tracks commissions but does not pay them out.

### RevenueCat on iOS and Android

Configure an offering, use the Actnow `user.id` as the RevenueCat App User ID, and match store product IDs to the [shared mapping](packages/common/src/store-products.ts). Put only the platform **public SDK keys** in the mobile app. Set `REVENUECAT_WEBHOOK_AUTH_TOKEN` on the Worker and register `POST /api/webhooks/revenuecat` with `Authorization: Bearer <REVENUECAT_WEBHOOK_AUTH_TOKEN>`.

Test purchase and restore with a native build and store sandbox. `ACTNOW_RUNTIME_ENV=production` ignores sandbox RevenueCat events and test Stripe events. See the [mobile guide](apps/mobile/README.md) for product ID examples.

### Upgrading from Polar

Back up D1 before applying [migration 0002](packages/db/src/migrations/0002_template_platform.sql). It archives old billing IDs and snapshots in `legacy_subscription_archive` and converts active or trialing paid plans with a known future end date into manual grants until that date. Review missing end dates, expired plans and cancellations before cutover. **The migration does not transfer payment methods or stop old renewals.** It also backfills login history from non-impersonated sessions.

## Development commands

Run commands from the repository root.

| Command                                      | Purpose                                                                                |
| -------------------------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm dev:web` / `pnpm dev:mobile`           | Start the web Worker / Expo Go.                                                        |
| `pnpm mobile:ios` / `pnpm mobile:android`    | Build and run the native app with Xcode / Android SDK.                                 |
| `pnpm test`                                  | Run unit and isolated Miniflare D1 integration tests.                                  |
| `pnpm check-types` / `pnpm check`            | Check all workspace types / lint and formatting.                                       |
| `pnpm db:generate` / `pnpm db:migrate:local` | Generate a migration after schema changes / apply local migrations.                    |
| `pnpm cf-typegen`                            | Regenerate Worker types after changing bindings.                                       |
| `pnpm build`                                 | Build the web client and Worker under `apps/web/dist`.                                 |
| `pnpm mobile:export`                         | Export iOS and Android JS bundles, not signed binaries. Supply the release API origin. |

## Deployment

1. In [wrangler.toml](apps/web/wrangler.toml), replace the Worker name, domains, D1 names and placeholder IDs, R2 buckets and rate-limit namespaces. Create separate resources for development and production. The Cloudflare Vite plugin uses 1.x because 2.x no longer reads Wrangler TOML.
2. Set Worker secrets using `pnpm --filter web exec wrangler secret put BETTER_AUTH_SECRET` and repeat for the providers you enable. Configure non-secret variables separately. Do not upload `.dev.vars`.
3. Review migrations and back up existing data. `pnpm db:migrate:remote` targets the remote **development** database; `pnpm db:migrate:production` targets **production**. Never seed production.
4. Run `pnpm test`, `pnpm check-types`, `pnpm check` and `pnpm build`. Run `pnpm deploy` only when ready to publish the Worker and web assets.
5. For mobile releases, configure your own EAS project and signing credentials. The [EAS profiles](apps/mobile/eas.json) cover development, preview and production.

## License

[MIT](LICENSE)
