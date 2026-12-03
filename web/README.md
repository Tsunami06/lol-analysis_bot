# Rift Ledger 网页端

Railway 从仓库 `main` 分支的 `/web` 目录构建 `Dockerfile`。健康检查访问 `/health`。

配置以下 Railway 服务变量。

| 变量 | 用途 |
| --- | --- |
| `DATABASE_URL` | 连接项目的 PostgreSQL 私网地址。应用在 `rift_ledger` schema 中建表。 |
| `ADMIN_PASSWORD` | 管理员登录密码，至少 16 个字符。 |
| `RIFT_ADMIN_RIOT_ID` | 超级管理员的完整游戏 ID。 |
| `AUTH_SECRET` | 用于签名会话的随机密钥，至少 32 个字符。 |
| `PUBLIC_ORIGIN` | 正式 HTTPS 地址。使用 Railway 默认域名时可由 `RAILWAY_PUBLIC_DOMAIN` 自动提供。 |
| `RIFT_DEMO_KEY` | 可选的 43 字符 Base64URL 演示链接密钥。配置后可在 `/demo/<key>` 查看仓库样本，演示不查询或写入真实战绩。 |
| `MATCH_SYNC_TOKEN` | 可选的服务端上传令牌，用于 `POST /api/sync`。 |

页面中的同步助手下载会绑定当前部署地址。首次切换站点时，在新站的「战绩同步」页重新下载 `rift-sync.mjs`，放到本仓库根目录后启动。


团战沙盘从每次同步的最近 20 局中，为至少两位配置成员同队的峡谷对局补采时间线。上线后需替换本地同步助手并重新同步，网站会按对局保存可用的时间线。精选按北京时间早上 6 点划分开黑场次，首页优先显示昨晚有片段的场次。管理员可在片段下补录队友署名及视角。

在项目根目录运行 `npm test`，可用仓库的灵活组排样本核对 42:19 大龙团、前后经济差和双门牙。

沙盘头像图集来自 CommunityDragon 的客户端头像素材。图集与 `public/replay-portraits.js` 的英雄 ID 顺序对应。 [素材来源](https://raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/v1/champion-icons/)
