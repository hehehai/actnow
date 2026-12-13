# Actnow · 全栈起步模板

[English](README.md) · [Expo 真机调试与打包](apps/mobile/README.md) · [订阅与迁移](README.md#billing)

一个仓库包含 Web、管理后台、iOS 和 Android。各端共用账号、oRPC 接口、D1 数据库和订阅权益。帖子列表是可替换的示例业务；新项目不需要重写登录、用户管理和支付流程。

## 第一次运行

使用 Node.js 24.3 以上的 24.x 版本和仓库锁定的 pnpm。可先执行 `corepack enable`。在仓库根目录运行：

```sh
pnpm install --frozen-lockfile
cp apps/web/.env.example apps/web/.dev.vars
openssl rand -hex 32
```

把生成的随机值填入 `apps/web/.dev.vars` 的 `BETTER_AUTH_SECRET`。已有本地配置时不要覆盖。只看示例不需要开通 Cloudflare、邮件或支付服务。

```sh
pnpm db:migrate:local
# 可选：仅首次体验时执行，会清空本地示例数据
pnpm db:seed
pnpm dev:web
```

访问 [Web 首页](http://localhost:3002)。如果执行了 seed，在[密码登录页](http://localhost:3002/signin?mode=password)使用本地演示账号 `admin@actnow.dev` / `password123`，打开[管理后台](http://localhost:3002/panel)。不要把演示账号或数据用于生产。

保持 Web 服务运行，在另一个终端执行 `pnpm dev:mobile`。iOS 模拟器和 Android 官方模拟器已有默认后端地址。真机需要将 [移动端配置示例](apps/mobile/.env.example) 复制到 `apps/mobile/.env.local`，把 `EXPO_PUBLIC_API_URL` 设为设备可访问的后端地址，不带 `/api`。Expo Go 能预览界面；OAuth 回调和商店内购需要原生构建。

## 不接支付也能验证订阅

1. 用本地管理员登录 Web，在 `/panel/users` 选择一个普通用户；用该用户在手机端登录。
2. 在后台填写原因并赠送限时 Pro。手机端刷新订阅，确认权益生效。
3. 撤销赠送，再次刷新。没有其他有效订阅时应回到免费版；后台 `/panel/logs` 可查看操作记录。

## 复制为新项目

| 要改的内容       | 入口                                                                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 品牌、域名与图标 | [站点信息](packages/common/src/site.ts)、[Web 配置](apps/web/vite.config.ts)、`apps/web/public`、[移动端标识](apps/mobile/app.json) 和 `apps/mobile/assets`        |
| 示例业务         | `apps/web/src/routes/(app)`、`apps/mobile/src/app/(tabs)/index.tsx`、`packages/api/src/routers/app`                                                                |
| 登录和邮件       | [Worker 环境示例](apps/web/.env.example)、[认证服务](packages/auth/src)、[邮件模板](packages/email/src)。`MOBILE_APP_SCHEME` 与移动端 `scheme` 保持一致。          |
| 套餐与商品       | [权益定义](packages/common/src/subscription.ts)、[商店商品映射](packages/common/src/store-products.ts)、Web 定价页和移动端付费墙。新业务的付费限制需在服务端执行。 |
| 部署资源         | [Wrangler 配置](apps/web/wrangler.toml) 中的 Worker 名称、域名、D1、R2 和限流命名空间；[EAS 构建配置](apps/mobile/eas.json) 绑定自己的项目。                       |

Web 用 Stripe Checkout 和 Portal，原生端通过 RevenueCat 接入 App Store 和 Google Play。两端以服务端权益为准。`VITE_*`、`EXPO_PUBLIC_*` 中只放公开配置，支付私钥与 Webhook 密钥仅放在 Worker。

旧项目升级前先备份 D1。迁移不会转移扣款方式，也不会停止旧平台的自动续订。上线前请阅读[迁移说明](README.md#upgrading-from-polar)和[部署清单](README.md#deployment)。

## 提交前检查

```sh
pnpm test
pnpm check-types
pnpm check
pnpm build
# 将以下示例域名换成自己的 HTTPS 后端地址
EXPO_PUBLIC_API_URL=https://api.example.com pnpm mobile:export
```

最后一条导出两个平台的 JS 包，不会生成签名安装包。真实支付还需要分别在 Stripe 测试环境和商店沙盒中验证。
