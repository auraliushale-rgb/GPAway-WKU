> 以下为线上服务说明。主分支可构建的功能及配置请以 [README](../README.md) 为准。

# GPAway · 温州肯恩大学个人四年学业规划与 GPA 管理系统

**GPAway** 是一个面向温州肯恩大学（Wenzhou-Kean University, WKU）本科生的独立个人四年学业规划、选课追踪与 GPA 管理系统。项目整合了 **21 个本科专业及方向的四年培养计划** 与 **20 项辅修（Minor）课程要求**，采用现代化云端全栈架构（Vercel Serverless + Supabase + Resend），提供从学业规划、双因素动态验证（TOTP 2FA）、隐私数据导出与永久删号，到申诉复核与安全审计的完整闭环体验，全面适配桌面端、iPad 与移动端浏览器。

> **独立运营声明**：GPAway 是由学生独立开发与维护的个人学业辅助平台，**非温州肯恩大学或美国肯恩大学官方系统**，与学校教务处及任何行政机构无隶属、合作或官方背书关系。

---

## 一、线上服务与域名矩阵

| 域名 / 路径 | 功能定位 |
| --- | --- |
| [`https://gpaway.cn`](https://gpaway.cn) | **主站**：账号登录/注册、美方与中方课程双体系管理、4.0 GPA 计算、辅修追踪、云端同步与个人设置 |
| [`https://privacy.gpaway.cn`](https://privacy.gpaway.cn) | **隐私与数据门户**：个人学业与账号全量数据导出（JSON 归档）、导出历史下载、永久删除账号 |
| [`https://gpaway.cn/legal/terms`](https://gpaway.cn/legal/terms) | **协议中心**：公开《服务条款》与《隐私权政策》全文与目录导航 |
| [`https://gpaway.cn/account/suspended`](https://gpaway.cn/account/suspended) | **账号暂停说明页**：展示暂停时间、原因说明、申诉指引及数据导出/删除入口 |
| [`https://gpaway.cn/account/appeal`](https://gpaway.cn/account/appeal) | **账号申诉页**：支持登录后或通过通知邮件中的 7 天免密签名链接提交人工复核申诉 |
| [`https://admin.gpaway.cn`](https://admin.gpaway.cn) | **运营与安全管理后台**：纯 TOTP 动态验证登录，用于用户状态审计、申诉复核、数据导出审批与官方收件箱回复 |

---

## 二、核心功能全景

### 1. 四年培养计划与双体系课程管理
- **21 个本科专业全覆盖**：内置金融学、会计学、计算机科学、商业分析、数据分析、经济学、英语、创业学、环境科学、影视传媒、全球商业、平面设计、工业设计、室内设计、市场营销、心理学、公共关系、供应链管理、建筑学、生物学、化学等四年培养计划与先修逻辑。
- **20 项辅修（Minor）体系**：内置会计、艺术史、生物信息学、生物、化学、传播学、计算机科学、经济学、英语、金融、金融科技、历史、管理、市场营销、数学、哲学与宗教、政治学、心理学、社交媒体、可持续发展科学等辅修要求。
- **美方 / 中方双课程体系**：分别管理美方已注册课程（Registered）、计划课程（Planned）、辅修课程（Minor）以及中方思政/通识课程，实时核算学分进度与 4.0 制 GPA。
- **原版培养方案 PDF 下载**：内置各专业四年培养计划与辅修官方 PDF 文档（`docs/`），可在设置与辅修页面直接查阅或下载。
- **数据备份与课程同步**：支持随时导出/导入本地 JSON 备份，并支持搭配同步流程快速导入课表与成绩。

### 2. 云端账号体系与多端同步
- **多种登录方式**：支持邮箱密码登录、邮箱验证码注册/找回，以及 **Google OAuth 2.0 + PKCE** 安全直连登录。
- **乐观锁云端同步**：学业规划状态通过 Supabase 数据库乐观锁版本号（`revision`）进行多端同步，发生多设备并发冲突时自动保留本机记录并提示用户备份，防止数据覆盖丢失。
- **严格协议合规流程**：新用户注册或协议版本更新时，强制弹出完整《服务条款》与《隐私权政策》，需完成 **15 秒阅读倒计时 + 主动勾选同意框** 后方可继续，并将协议版本号与时间戳持久化写入服务端 `gpaway_agreement_consents` 审计表。

### 3. 用户端动态验证器（TOTP 2FA）
- **主流验证器全兼容**：支持 **Okta Verify、Microsoft Authenticator、Google Authenticator** 及所有符合 RFC 6238 标准的动态验证器应用，单账号最多支持 **10 个验证器共存**（可自定义备注名与单独管理）。
- **精细化安全策略**：
  - **添加新验证器**：必须先通过注册邮箱 6 位验证码核验，方可生成服务端渲染的 SVG 二维码与 Base32 手动密钥，扫码并输入 6 位动态验证码完成绑定。
  - **开启登录动态验证**：已绑定至少 1 个验证器后，在设置页拨动开关即可直接开启，**无需额外邮箱验证**。
  - **关闭登录动态验证**：**必须先通过注册邮箱 6 位验证码认证**后方可关闭（移除最后一个验证器时同样受此保护）。
- **登录页原位无缝核验与邮箱兜底**：
  - 开启 2FA 后，用户在登录页输完邮箱密码点击登录，原登录卡片会**原位平滑切换为 6 位动态验证码输入框**；未完成验证前绝不放行进入主站，刷新页面也会自动清除未完成的临时会话防止绕过。
  - 提供**「验证器无法使用？改用邮箱验证码登录」**兜底选项，点击后自动发送 6 位登录安全验证码至注册邮箱即可完成登录。

### 4. 隐私权与数据主体权利中心（`privacy.gpaway.cn`）
- **全量个人数据导出**：一键打包账号基础信息、云端学业课程状态、协议同意记录、暂停与申诉历史为结构化 JSON 文件（`gpaway.export.v2`），存入 Supabase 私有存储桶（`gpaway-exports`）。
- **免密签名直链下载**：导出完成后自动发送邮件通知，点击邮件内链接可通过 **7 天有效 HMAC 签名令牌**直接下载（若导出请求被管理员拒绝或超过 7 天有效期，下载立即阻断）。
- **永久删除账号**：需完成 **6 位邮箱验证码 + 主动二次确认**；删除时自动清理用户在私有存储桶中的全部历史导出文件、尝试调用 **Google OAuth Token Revocation 官方接口**撤销第三方授权、写入脱敏删除审计记录，并发送删除确认邮件。

### 5. 防滥用保护与账号申诉流程
- **更换专业验证与频率限制**：更换专业前需完成 6 位邮箱验证码核验；若系统检测到账号在 **1 个月内频繁更换专业达 3 次**，将自动触发账号暂停并发送含 **7 天免密申诉令牌** 的通知邮件。
- **独立申诉与人工复核**：被暂停用户可通过 `/account/appeal`（支持登录后或邮件免密链接）提交 10–4000 字申诉说明，管理员复核通过后自动解除暂停并发送结果通知邮件。

### 6. 品牌事务邮件与通知体系
基于 Resend 构建统一宣纸视觉风格（米白底色、深红主色、衬线体与统一安全提醒）的事务邮件与自动化通知系统，涵盖：
- 更换专业验证码、删除账号验证码
- 添加动态验证器验证码、关闭动态验证验证码、登录备用邮箱验证码
- 已绑定新动态验证器安全提醒、登录动态验证已关闭安全提醒
- 账号暂停通知、申诉已受理、申诉通过/驳回、数据导出完成/失败、账号已永久删除确认

### 7. 运营与安全管理后台（`admin.gpaway.cn`）
- **纯 TOTP 动态验证登录**：历史密码/邮箱登录接口已永久禁用（返回 `403`），支持多台设备绑定共存动态验证器（绑定新设备需经服务端授权邮箱 6 位验证码核验）。
- **全维度运营审计**：包含系统总览、注册用户明细与登录设备/IP/城市级地理位置审计、账号手动暂停与解封、申诉工单复核、数据导出审批（批准/拒绝），以及官方邮箱（`support@gpaway.cn` / `privacy@gpaway.cn`）收件箱查阅与直接回复。

---

## 三、技术架构与目录结构

### 技术栈
- **前端**：原生 HTML5 / CSS3 / Vanilla ES Modules + `esbuild` 打包云端账号入口 + Liquid Glass 质感交互组件（兼容 Chrome / Safari / Edge / 移动端，已针对 Windows Chrome GPU 合成闪烁做原生模糊层优化）
- **后端**：Vercel Serverless Functions（Node.js CommonJS，位于 `api/`）
- **数据库与认证**：Supabase（PostgreSQL + Auth + Storage + Row Level Security + SECURITY DEFINER RPC）
- **邮件服务**：Resend（事务发信与官方域名收信）
- **动态口令与二维码**：基于 Node.js 原生 `node:crypto` 实现的 RFC 6238 TOTP + AES-256-GCM 密钥加密 + `qrcode` 服务端 SVG 渲染

### 目录结构

```text
GPAway-WKU/
├── index.html                  # 主站入口（登录/注册 + 学业规划工作台 + 个人设置）
├── privacy.html                # 隐私与数据门户（privacy.gpaway.cn）
├── admin.html                  # 管理员后台（admin.gpaway.cn）
├── terms.html                  # 公开协议中心（服务条款与隐私权政策）
├── suspended.html              # 账号暂停说明页（/account/suspended）
├── appeal.html                 # 账号申诉页（/account/appeal）
├── vercel.json                 # 子域路由重写、静态资源缓存与安全响应头配置
├── package.json                # 依赖清单与构建脚本
├── scripts/
│   └── patch-index.js          # 构建期补丁脚本（协议同步、开源字体净化、资源版本号刷新）
├── api/
│   ├── account-status.js       # 账号状态查询与登录审计日志上报
│   ├── admin.js                # 管理后台全功能接口（纯 TOTP 登录、用户/申诉/导出/收件箱）
│   ├── appeal.js               # 账号暂停申诉查询与提交（支持邮件签名令牌）
│   ├── cloud-config.js         # 前端公开配置下发
│   ├── delete-account.js       # 账号永久删除与 Google OAuth 撤销
│   ├── export-data.js          # 个人数据打包导出与 7 天免密签名直链下载
│   ├── google-exchange.js      # Google OAuth 2.0 PKCE 授权码兑换
│   ├── major-change.js         # 专业更换邮箱验证码与防滥用自动暂停
│   ├── user-totp.js            # 用户端动态验证器管理、开关与登录二次核验
│   └── _lib/
│       ├── admin-auth.js       # 管理员会话 Cookie、HMAC 验证码与防暴力破解锁定
│       ├── email.js            # 统一品牌邮件模板、幂等自动化发信与令牌签发
│       ├── supabase.js         # 白名单 CORS、Cookie 解析、身份鉴权与 Service Role 封装
│       ├── totp.js             # RFC 6238 TOTP、Base32 编解码与 AES-256-GCM 加解密
│       └── user-totp-email.js  # 用户端动态验证器 5 套专属事务与通知邮件模板
├── assets/
│   ├── cloud-account-entry.js  # 云端账号源码入口（构建时打包为 cloud-account.js）
│   ├── compliance-auth-patch.js# 登录体验、路径路由同步与 15 秒协议强校验补丁
│   ├── user-totp.js            # 设置页动态验证器管理与登录页原位二次验证组件
│   ├── subpage-auth.js         # 隐私门户与申诉子页统一登录组件
│   ├── auth-sketch.js          # 登录页手绘动效画布
│   ├── core-app.js             # 主站课程、学分与 GPA 核心计算引擎
│   ├── major-plans.js          # 21 个本科专业四年培养计划数据
│   ├── minor-plans.js          # 20 项辅修课程要求数据
│   ├── ge-catalog.js           # 通识教育（GE）课程目录
│   ├── styles.css              # 主站全局样式
│   ├── compliance-overrides.css# 全站开源字体规范、GPU 防闪烁与动态验证器样式
│   ├── public-terms.css        # 协议中心样式
│   ├── subpages.css            # 子页面统一样式
│   └── fonts/                  # 100% 开源可商用字体（Tinos + 思源宋体）及 OFL 授权文件
├── docs/                       # 21 个专业与 20 项辅修的原版 PDF 培养方案文档
└── supabase/migrations/        # PostgreSQL 表结构、RLS 与安全函数迁移脚本
```

---

## 四、安全设计与合规保障

- **密钥与凭据安全**：所有用户与管理员 TOTP 种子密钥均通过 **AES-256-GCM**（随机 96-bit IV + AuthTag）加密落库；一次性验证码仅存储 **HMAC-SHA256** 摘要，不存明文。
- **防重放与防暴力破解**：TOTP 校验记录 `last_step` 防止同一 30 秒窗口重放；连续验证失败 5 次自动触发 15 分钟锁定。
- **数据库最小权限隔离**：全部业务与审计内部表均开启 **PostgreSQL Row Level Security (RLS)**（默认拒绝 `anon` 与 `authenticated` 直接读写，仅允许后端 `service_role` 访问）；所有 `SECURITY DEFINER` 函数均锁定 `search_path = ''`。
- **会话与传输安全**：管理员会话采用 `HttpOnly; Secure; SameSite=Strict` Cookie 且数据库仅存 SHA-256 哈希；全站配置 `Strict-Transport-Security`（HSTS）、`X-Frame-Options: DENY`、`X-Content-Type-Options: nosniff`、`Referrer-Policy` 与 `Permissions-Policy` 安全响应头。
- **零开放重定向与严格 CORS**：后端仅对 `gpaway.cn`、`www.gpaway.cn`、`privacy.gpaway.cn`、`admin.gpaway.cn` 开放白名单 CORS；OAuth 登录回跳地址经过严格白名单校验。

---

## 五、开源组件与字体版权说明

本项目所有第三方代码依赖与字体资产均已通过开源许可证扫描，**无任何 GPL / AGPL 等强传染性协议，无闭源商业字体依赖**：

| 资产 / 依赖 | 版本 / 来源 | 开源协议 | 商用说明 |
| --- | --- | --- | --- |
| `@supabase/supabase-js` | `2.120.0` | **MIT** | 宽松开源，可自由商用 |
| `qrcode` | `^1.5.4` | **MIT** | 宽松开源，可自由商用 |
| `react` / `react-dom` | `19.3.1` | **MIT** | 宽松开源，可自由商用 |
| `glisse` | `1.0.2` | **MIT** | 宽松开源，可自由商用 |
| `esbuild`（构建工具） | `0.28.2` | **MIT** | 仅用于构建打包 |
| `tslib`（间接依赖） | `2.8.1` | **0BSD** | 无限制开源 |
| **Tinos**（英文与数字字体） | `assets/fonts/tinos-*.woff2` | **SIL OFL 1.1** | 免费可商用，仓库已附 `Tinos-OFL.txt` |
| **思源宋体 / Noto Serif SC**（中文字体） | `assets/fonts/noto-serif-sc-*.woff2` + 完整字符集 | **SIL OFL 1.1** | 免费可商用，仓库已附 `NotoSerif-OFL.txt` |

---

## 六、构建与环境变量说明

### 本地构建命令

```bash
npm install
npm run build
```

`npm run build` 将依次执行：
1. `node scripts/patch-index.js`：同步协议条款至注册弹窗、净化开源字体声明、统一刷新静态资源缓存版本；
2. `npm run build:cloud`：通过 `esbuild` 将 `assets/cloud-account-entry.js` 打包压缩为 `assets/cloud-account.js`。

### 服务端所需环境变量（Vercel）
- `GPAWAY_SUPABASE_URL`：Supabase 项目地址
- `GPAWAY_SUPABASE_PUBLISHABLE_KEY`：Supabase 公开 Publishable Key
- `GPAWAY_SUPABASE_SERVICE_ROLE_KEY`：Supabase 服务端 Service Role Key（仅服务端使用）
- `GPAWAY_GOOGLE_WEB_CLIENT_ID` / `GPAWAY_GOOGLE_WEB_CLIENT_SECRET`：Google OAuth 2.0 Web 凭据
- `GPAWAY_RESEND_API_KEY`：Resend 发信与收信 API Key
- `GPAWAY_SUSPENDED_CODE_SECRET` / `GPAWAY_ADMIN_SESSION_SECRET`：验证码 HMAC、令牌签名与 TOTP 密钥加密主密钥

---

## 七、免责声明

1. **非官方声明**：GPAway 为学生个人独立开发与运营的学业辅助工具，与温州肯恩大学（WKU）、美国肯恩大学（Kean University）及其教务、行政部门无任何官方关联或背书。
2. **学业规则核对**：站内收录的培养方案、先修课程、辅修要求及绩点换算规则仅供参考，可能因学校官方培养方案修订而存在滞后或差异。所有选课决策、学分认定、辅修资格及毕业审核结果，**请一律以学校官方教务系统（KeanWISE）与教务处最新正式通知为准**。
3. **数据备份建议**：尽管平台提供云端同步与个人数据导出服务，仍建议用户在重要选课或毕业审核节点定期导出 JSON 备份自行留存。
4. **责任限制**：因依赖本工具计算结果、规划建议或第三方网络服务波动而导致的任何选课失误、学业进度偏差或数据损失，本项目不承担相关法律或学业责任。
