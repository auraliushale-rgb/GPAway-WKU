# GPAway · 温州肯恩大学学业规划与 GPA 管理

面向温州肯恩大学（WKU）学生的非官方学业规划工具，收录 21 个本科专业及方向和 20 项辅修要求，支持四年课程规划、成绩追踪、GPA 计算与云端同步。

[访问主站](https://gpaway.cn/) · [线上功能说明](docs/online-service.md) · [新版源码归档](https://github.com/auraliushale-rgb/GPAway-WKU/tree/archive/production-20261212)

## 版本与运行

当前仓库基于 `feature/compliance-subdomains` 的历史快照，线上隐私门户、动态验证器等后续代码未完整合入。新版归档仅包含已核对的文件，不能单独部署。

使用 Node.js 24 和 npm 10（本次验证环境）。从干净检出执行以下命令。

```sh
npm ci
npm run build
npm run build:glisse
```

`build` 先对首页执行补丁，再调用 `build:cloud` 打包云账号脚本。`build:glisse` 单独打包 React 界面。构建会改写已跟踪的 `index.html`、`assets/cloud-account.js` 和 `assets/glisse-ui.js`，请在隔离副本构建或在提交之前核查差异。

本快照没有 npm 启动和测试脚本。装有 Vercel CLI 时，可以在本地使用 `vercel dev` 启动页面与接口。页面映射见 `vercel.json`，本地可按文件名访问页面。静态服务器仅供检查页面资源，不能执行 `api/` 中的函数。

## 账号和服务端配置

本地账号使用浏览器存储。配置云服务后，可使用邮箱和 Google 登录。数据库迁移见 `supabase/migrations/`，邮件模板见 `supabase/templates/`。私密值放在部署环境或本地开发环境中，禁止提交到仓库或写入浏览器脚本。

| 环境变量 | 用途 |
| --- | --- |
| `GPAWAY_SUPABASE_URL`、`GPAWAY_SUPABASE_PUBLISHABLE_KEY` | 项目地址和可公开的客户端密钥 |
| `GPAWAY_SUPABASE_SERVICE_ROLE_KEY` | 仅服务端使用的数据库管理密钥 |
| `GPAWAY_GOOGLE_WEB_CLIENT_ID`、`GPAWAY_GOOGLE_WEB_CLIENT_SECRET` | Google 登录，只有客户端 ID 可公开。回调为 `https://gpaway.cn/` |
| `GPAWAY_RESEND_API_KEY` | 服务端发信 |
| `GPAWAY_SUSPENDED_CODE_SECRET` | 敏感操作验证码签名 |
| `GPAWAY_ADMIN_SESSION_SECRET` | 管理员设置码签名。建议独立设置，旧配置仍可回退到验证码密钥 |

跨域请求只接受代码中列出的 HTTPS 站点以及与 `VERCEL_URL`、`VERCEL_BRANCH_URL` 或 `VERCEL_PROJECT_PRODUCTION_URL` 精确匹配的部署主机。以上平台变量由部署环境提供，值为不含协议和路径的主机名。

## 主要功能

- **自由注册与本地隔离**：支持自由创建本地账号并管理个人资料与头像；本地模式将记录保存在当前浏览器，使用云账号时可同步到云端。
- **课程管理**：按所选专业查看四年培养计划，登记美方与中方课程，查看辅修要求，并跟踪修读状态、学分和绩点。
- **原版资料下载**：在「设置」下载所选专业的四年培养计划，在「辅修课程要求」下载相应辅修的原版 PDF。
- **课程同步（测试中）**：支持搭配浏览器同步插件读取 KeanWISE 课表与成绩信息，并一键导入至当前账号。
- **本地数据备份与恢复**：支持随时导出 / 导入 JSON 备份文件，便于跨设备迁移或自行留存。

## 免责声明

1. **非官方声明**：本工具为非官方个人学业辅助项目，与学校官方及其任何教务、行政机构无隶属、合作或官方背书关系。
2. **数据与规则核对**：页面内置的课程清单、学分要求、先修关系、辅修政策及绩点换算规则仅供参考，可能因学校培养方案更新或版本差异而存在偏差。所有选课、学分认定、辅修资格及毕业审核结果均请以学校官方教务系统与教务处最新正式通知为准。
3. **本地存储风险**：个人记录保存在当前浏览器中。清除站点数据或删除账号会清除本地记录，更换设备时可用 JSON 备份迁移。
4. **责任限制**：因依赖本工具计算结果或数据同步功能而产生的任何选课失误、学业规划偏差或数据丢失，本工具不承担相应责任。
