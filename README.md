# 鸭脖专栏（yabo-column）

一个跑在 Cloudflare Pages 上的社区网站，包含用户系统与三个板块：

| 板块 | 路由 | 说明 |
| --- | --- | --- |
| 鸭脖闲置 | `/market` | 发布闲置物品，买家发起约见（时间 + 地点），卖家接受 / 拒绝，卖家可标记售出 |
| 鸭脖奇闻趣事 | `/stories` | 发布身边奇闻，1–5 星评分，多级评论（最多 5 层），评分 Top 3 挂榜 |
| 鸭脖避吃榜 | `/roast` | 添加避吃对象，1–10 分打分 + 文字评价，按分数排序，领奖台展示前三 |

技术栈：**Remix v2（经典编译器）+ Cloudflare Pages Functions + D1（SQLite）+ R2（对象存储）+ KV（预留限流）**。
样式为纯手写 CSS，无 Tailwind、无 UI 库，已做移动端适配（`@media (max-width: 720px)`）。

> 全站**不含支付功能**：不收取任何费用、不生成订单、不涉及金额扣款。交易类页面均带免责声明。

---

## 目录结构

```
yabo-column/
├── app/
│   ├── components/
│   │   ├── CommentTree.tsx      # 多级评论树（展开 / 收起回复）
│   │   ├── Layout.tsx           # 全站骨架：头部导航 + 页脚
│   │   └── Podium.tsx           # 避吃榜领奖台（Top1/2/3 高低差）
│   ├── lib/
│   │   ├── auth.server.ts       # 密码哈希、邮箱验证码、会话、requireUser
│   │   ├── comment.server.ts    # 评论树构建（path/depth，深度上限 5）
│   │   ├── context.ts           # CloudflareEnv / AppLoadContext 类型声明
│   │   ├── format.ts            # 时间、分类、成色、约见状态文案与 safeJsonParse
│   │   ├── ids.ts               # newId() / nowSec()
│   │   └── rank.server.ts       # 贝叶斯加权排行（stories / figures）
│   ├── routes/
│   │   ├── _index.tsx           # 首页：三板块导流 + 榜单
│   │   ├── api.upload.tsx       # POST /api/upload 图片上传（R2 优先，未开通时写 D1 media 表）
│   │   ├── auth.login.tsx       # 登录
│   │   ├── auth.logout.tsx      # 退出
│   │   ├── auth.register.tsx    # 注册（邮箱验证码）
│   │   ├── market._index.tsx    # 闲置列表 + 分类筛选
│   │   ├── market.new.tsx       # 发布闲置（最多 6 张图）
│   │   ├── market.$id.tsx       # 闲置详情 + 约见表单 + 卖家处理
│   │   ├── media.$.tsx          # GET /media/* 读图（R2 → D1 兜底）
│   │   ├── roast._index.tsx     # 避吃榜列表 + 领奖台
│   │   ├── roast.new.tsx        # 添加避吃对象
│   │   ├── roast.$id.tsx        # 避吃详情 + 打分评价
│   │   ├── stories._index.tsx   # 奇闻列表 + Top3 悬挂
│   │   ├── stories.new.tsx      # 发布奇闻（可传封面）
│   │   └── stories.$id.tsx      # 奇闻详情 + 打分 + 评论
│   ├── entry.client.tsx
│   ├── entry.server.tsx
│   ├── root.tsx
│   └── ...
├── functions/
│   └── [[path]].ts              # Pages Functions 入口，转交 Remix Worker 构建产物
├── migrations/
│   └── 0001_init.sql            # D1 建表 + 索引
├── public/
│   ├── app.css                  # 全站样式
│   └── favicon.ico
├── .dev.vars.example
├── .gitignore
├── package.json
├── remix.config.js
├── remix.env.d.ts
├── tsconfig.json
└── wrangler.toml
```

---

## 本地开发

```bash
# 1. 安装依赖（Node 18+）
npm install

# 2. 准备本地环境变量
cp .dev.vars.example .dev.vars
# 编辑 .dev.vars，改成自己的随机串（至少 32 字符更安全）

# 3. 创建本地 D1 并执行建表
npx wrangler d1 create yabo-db          # 云端创建，把返回的 database_id 填进 wrangler.toml
npx wrangler d1 execute yabo-db --local --file=./migrations/0001_init.sql

# 4. 启动开发服务器（wrangler pages dev，带 D1 / R2 本地模拟）
npm run dev
```

`npm run dev` 等价于 `remix build && wrangler pages dev ./public --d1 DB --r2 BUCKET --kv RATE`。
静态资源由 Remix 构建写入 `public/build/`（`publicPath: "/build/"`），`public/` 整体即为 Pages 的构建输出目录，
因此 `public/app.css` 会以 `/app.css` 对外提供。

其它脚本：

```bash
npm run build          # 生产构建，产出 public/build（静态资源）与 build/server/index.js
npm run typecheck      # tsc --noEmit
npm run deploy         # wrangler pages deploy ./public
```

---

## Cloudflare 资源准备

1. **D1 数据库**

```bash
npx wrangler d1 create yabo-db
# 输出中的 database_id 填入 wrangler.toml 的 [[d1_databases]]
npx wrangler d1 execute yabo-db --remote --file=./migrations/0001_init.sql
```

2. **R2 存储桶**

```bash
npx wrangler r2 bucket create yabo-media
```

3. **KV（预留，用于后续限流）**

```bash
npx wrangler kv namespace create RATE
# 输出的 id 填入 wrangler.toml 的 [[kv_namespaces]]
```

4. **环境变量**（Cloudflare Pages → Settings → Environment variables）

| 变量 | 用途 | 建议 |
| --- | --- | --- |
| `SESSION_SECRET` | 会话签名/加盐 | 32 位以上随机串 |
| `CODE_SECRET` | 邮箱验证码哈希加盐 | 32 位以上随机串 |
| `RESEND_API_KEY` | 验证码邮件发送（Resend） | 配好后验证码只走邮件、不回显 |
| `MAIL_FROM` | 邮件发件人 | 形如 `鸭脖专栏 <noreply@your-domain>`，域名需在 Resend 验证 |
| `ALLOW_TEST_CODE` | 内测回显开关 | 仅内测期设为 `1`；对外开放注册前删除 |

本地写入 `.dev.vars`（已在 `.gitignore` 中忽略，切勿提交）。

---

## 部署到 Cloudflare Pages

方式一（推荐，Git 集成）：在 Cloudflare Dashboard 创建 Pages 项目，连接仓库后设置

- 构建命令：`npm run build`
- 构建输出目录：`public`

方式二（CLI）：`npm run build && npm run deploy`。

首次部署后请在 Pages 项目的 **Bindings** 中确认已绑定：

- D1：变量名 `DB` → `yabo-db`
- R2：变量名 `BUCKET` → `yabo-media`
- KV：变量名 `RATE` → 对应 namespace

---

## 线上环境现状（2026-11-29）

| 项 | 值 / 状态 |
| --- | --- |
| GitHub 仓库 | https://github.com/alanwakelhk-jpg/yabo-column （public，`main`） |
| Pages 生产项目 | `yabo-column-git`（**Git 集成**，推送 `main` 自动构建部署） |
| 生产域名 | https://yabo-column-git.pages.dev （已上线，四页 HTTP 200，404 正常） |
| 旧直传项目 | `yabo-column`（Direct Upload，仅保留历史部署，不再更新） |
| 自定义域 | `yabo.alanwakelhk.xyz`（**已生效**，CNAME → `yabo-column-git.pages.dev` 已代理，Pages 域名状态 active，HTTPS 200） |
| D1 | `yabo-db` / `8a5d89c2-4142-4456-baa5-3bfb6b76c07d` / 线上已执行 `0001_init.sql` + `0002_media.sql`（13 张表，含 `media`） |
| KV | `yabo-column-RATE` / `a72c5056fe6b41b1bdfdb70ccab79514` |
| R2 | `yabo-media` **未启用**（需先在 Dashboard 添加付款方式再订阅 R2）；图片当前由 D1 的 `media` 表兜底 |
| 环境变量 | `CODE_SECRET`、`SESSION_SECRET`（secret_text，已通过 `wrangler pages secret put` 写入）；`ALLOW_TEST_CODE=1` 由 `wrangler.toml` 的 `[vars]` 随部署注入 |
| 邮件服务 | Resend 未接入（缺 `RESEND_API_KEY`），验证码暂以内测回显下发 |
| 自动部署 | 推送 `main` → GitHub Actions → Cloudflare 部署钩子 → 自动构建（`CF_DEPLOY_HOOK` 存在仓库 Secret 中） |

自定义域名已完成接入（`alanwakelhk.xyz` 区域）：

```
类型 CNAME  名称 yabo  目标 yabo-column-git.pages.dev  代理 已代理(橙色云)   TTL 自动
```

Pages 域名状态已变为 `active`，证书已由 Cloudflare 自动签发，`https://yabo.alanwakelhk.xyz` 四页 HTTP 200、不存在页 404。

图片存储：R2 未开通前，`/api/upload` 写入 D1 的 `media` 表（base64，单张 ≤ 600KB），`/media/*` 先查 R2、未命中再查 D1，前端无需改动。开通 R2 后把 `wrangler.toml` 中被注释的三行恢复并重新部署，上传会自动优先走 R2（单张上限恢复到 5MB）：

```toml
[[r2_buckets]]
binding = "BUCKET"
bucket_name = "yabo-media"
```

日常部署（改了代码之后）：推到 `main` 即自动构建并发布，无需手动执行 wrangler。

```bash
git add -A && git commit -m "feat: xxx" && git push origin main
```

构建配置（云端已设置）：构建命令 `npm run build`，输出目录 `public`，根目录 `/`。
手动兜底部署：`npm run build && npx wrangler pages deploy ./public --project-name yabo-column-git --branch main`。

修改服务端密钥后必须重新部署一次才会生效。

> 注意：本机到 `github.com:443` 的网络当前不稳定（TLS 被重置），`git push` 可能失败；此时可用 GitHub API 提交（见仓库 issue 记录）或在其他网络环境推送。

---

## 数据模型速览

| 表 | 作用 |
| --- | --- |
| `users` | 用户（邮箱唯一、`role` 预留 admin） |
| `email_codes` | 注册/找回验证码（只存哈希、带过期与尝试次数） |
| `sessions` | 登录会话（主键为 token 的 sha256） |
| `items` / `item_deals` | 闲置物品 / 约见记录（同一买家对同一物品仅一条进行中约见） |
| `stories` / `story_ratings` / `story_comments` | 奇闻 / 1–5 星评分 / 多级评论（`path` + `depth`） |
| `figures` / `figure_reviews` | 避吃对象 / 1–10 分评价（每人一条，可更新） |
| `reports` | 举报（预留，`target_type` + `target_id`） |

所有列表查询均命中 `(status/dimension, created_at DESC)` 复合索引，分页无临时排序。

---

## 已知限制 / 上线前必做

1. **注册验证码走邮件（Resend），内测模式仍会回显**：
   - 配置 `RESEND_API_KEY` 后，`send-code` 请求会调用 Resend 发送 6 位验证码邮件，页面只提示「已发送」，**不再回显验证码**。
   - 未配置邮件服务时：若环境变量 `ALLOW_TEST_CODE=1` 则回显验证码（当前生产环境处于该内测状态），否则返回 503 并提示联系站长。
   - **正式对外开放前必做**：在 Cloudflare Pages 环境变量中删除 `ALLOW_TEST_CODE`，并配置 `RESEND_API_KEY` 与 `MAIL_FROM`（发件域名需在 Resend 完成 SPF/DKIM 验证）。
2. **无支付**：站内不提供任何支付、担保交易、资金托管能力，仅做信息发布与约见沟通。
3. **图片上传**：仅 JPG / PNG / WebP；有 R2 时单张 ≤ 5MB，仅 D1 兜底时单张 ≤ 600KB；服务端按 `scope/{userId}/` 前缀校验归属。
4. **KV 限流预留未接入**：`RATE` 绑定已在 `wrangler.toml` 中声明，业务侧暂未启用；如需防刷可在 `api.upload` 与 `auth` 路由加计数。
5. **举报入口**：`reports` 表已建，前端暂未提供入口。

---

## 免责声明

- 鸭脖闲置：本平台仅提供信息发布与沟通渠道，不参与任何交易、不提供支付功能，交易风险由双方自行承担。
- 鸭脖避吃榜：本栏目为社区用户主观评价，不代表平台立场；禁止发布真实身份信息、侮辱诽谤内容，违规内容将被删除。
