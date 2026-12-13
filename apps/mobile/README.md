# Actnow · Expo 移动端起步模板

这是 monorepo 中的原生客户端，不是另一套后台。iOS、Android、Web 共用 Better Auth 用户、oRPC API、D1 数据库与订阅权益。移动端使用 Expo SDK 58、React Native 0.88、Expo Router、TypeScript，Web 仍由 `apps/web` 提供。

## 本地运行

在仓库根目录使用 Node 24.3+ 和项目锁定的 pnpm 12。先按[中文起步指南](../../README.zh-CN.md)配置 Worker（尤其是 `BETTER_AUTH_SECRET`）。不要把 Web 的 `.dev.vars` 复制到客户端。

```sh
pnpm install --frozen-lockfile
pnpm db:migrate:local
# 可选：pnpm db:seed 会清空并重新填充本地示例数据
pnpm dev:web
```

另开终端，在根目录启动：

```sh
pnpm dev:mobile
```

- **iOS 模拟器**：默认连接 `http://localhost:3002`。
- **Android 官方模拟器**：默认连接宿主机 `http://10.0.2.2:3002`。
- **真机**：复制 `apps/mobile/.env.example` 到 `apps/mobile/.env.local`，设置 `EXPO_PUBLIC_API_URL` 为手机可访问的后端源地址，不含 `/api` 或路径。建议使用 HTTPS 的开发 Worker。局域网调试需要 Web 服务监听局域网网卡，例如在 `apps/web` 运行 `CLOUDFLARE_ENV=development pnpm exec vite dev --host 0.0.0.0 --port 3002`；仅在可信网络使用。不要在真机填 `localhost`。修改环境后重新启动 Metro。
- **没有支付密钥也能运行**：Expo Go 可预览首页、账号、主题与订阅页，连接后端后可用邮箱密码或验证码登录。首次验证码登录自动建号，需配置 Resend。没有邮件服务时，可在本地 seed 后用[示例账号](../../README.md#setup)选择密码登录。
- **没有后端时**：仍能打开导航和本机偏好设置，动态内容会提示连接失败，不用模拟登录或虚假权益。

## 作为新项目复用

1. **标识**：修改 `app.json` 的 `name`、`slug`、`scheme`、`ios.bundleIdentifier`、`android.package`，替换 `assets/` 下的图标与启动图。在 Worker 中把 `MOBILE_APP_SCHEME` 改为同一个 scheme，不带 `://`。若改动客户端 User-Agent，请同步调整 `packages/common/src/user-source.ts` 的原生端来源识别。
2. **业务入口**：替换 `src/app/(tabs)/index.tsx` 的示例内容列表与 `src/app/paywall.tsx` 的示例权益文案。主题在 `src/lib/theme.ts`，中英文与外观偏好在 `src/lib/preferences.tsx`。默认跟随系统，设备偏好不会覆盖 Web 端账号设置。
3. **账号**：`src/lib/api.ts` 只在类型层引用服务端路由，使用 Better Auth Expo 插件和 SecureStore 管理登录态。`src/app/_layout.tsx` 区分访客与登录路由；权限和账户状态由服务端再次校验。个人资料、设备会话、反馈、订阅页均可复用。
4. **可选 OAuth**：在 Worker 配置 Google 或 GitHub，向提供商登记 `https://你的域名/api/auth/callback/google` 或 `https://你的域名/api/auth/callback/github`，再设置移动端对应的 `EXPO_PUBLIC_GOOGLE_LOGIN` 或 `EXPO_PUBLIC_GITHUB_LOGIN` 为 `true`。需使用注册了自定义 scheme 的原生构建；Expo Go 不显示这些按钮。
5. **发布环境**：在每个 EAS 环境配置自己的 `EXPO_PUBLIC_API_URL`，预览和正式包必须使用 HTTPS。所有 `EXPO_PUBLIC_*` 都会打进客户端，仅放公开信息。不要放 Stripe 私钥、RevenueCat 私钥或 Webhook 密钥。发布前替换 `EXPO_PUBLIC_PRIVACY_URL` 和 `EXPO_PUBLIC_TERMS_URL` 为正式的 HTTPS 链接，并按产品要求完成上架合规检查。

## App Store / Google Play 订阅

- 在 RevenueCat 创建对应的 iOS、Android 应用，配置当前 Offering，填入平台 **公开 SDK Key**：`EXPO_PUBLIC_REVENUECAT_IOS_KEY`（`appl_`）、`EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`（`goog_`）。本模板不使用 Test Store，也不把用户跳转到 Stripe 购买原生订阅。
- 示例商品 ID：`actnow.pro_weekly`、`actnow.pro_monthly`、`actnow.pro_yearly`、`actnow.pro_plus_monthly`、`actnow.pro_plus_yearly`。客户端与 Webhook 共用 `packages/common/src/store-products.ts`；换命名时一起修改映射，商品与 entitlement 要匹配。价格取商店本地化结果。
- 将 RevenueCat Webhook 指向 Worker 的 `POST /api/webhooks/revenuecat`，授权头配置见[订阅说明](../../README.md#billing)。先在非生产环境用商店沙盒验证。生产 Worker 会忽略沙盒事件。
- RevenueCat App User ID 使用登录账号的 `user.id`。建议恢复策略选择 **Keep with original App User ID**。匿名用户不能付款。购买或恢复后，客户端有限次刷新 `app.billing.getEntitlement`，只有服务端确认才显示已开通。切换账号后重新关联购买身份。

## 原生构建与检查

```sh
# 本地原生开发包：iOS 需 macOS + Xcode，Android 需 Android SDK
pnpm mobile:ios
pnpm mobile:android
# 已安装开发包时
pnpm --filter @actnow/mobile run dev-client

# 检查依赖、类型、测试及两个平台的生产 JS 包
pnpm --filter @actnow/mobile exec expo install --check
pnpm check-types
pnpm test
EXPO_PUBLIC_API_URL=https://your-api.example.com pnpm mobile:export
```

`mobile:export` 导出 Metro/Hermes 包，不是签名后的 IPA 或 AAB。云构建请从 `apps/mobile` 登录 EAS，使用 `eas init` 绑定**自己的**项目，再按 `eas.json` 选择 `development`、`preview` 或 `production`。原生目录由 Expo 生成，不在 Git 中维护。
