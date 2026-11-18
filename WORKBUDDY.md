# 用 WorkBuddy 部署准点

请以解压后的文件夹为项目根目录。先读并遵循 `skills/publish-cloudflare-site/SKILL.md`，然后执行部署，目标是 `https://wa.laiborui.top/`。

1. 这是准点 2.2.0 的静态站点。发布目录是 `dist/`，无需构建。执行 `node test.cjs` 进行流程检查。将站点静态资源交给现有 `wrangler.jsonc` 配置，Cloudflare Workers Static Assets 无需额外后端或数据库。
2. 查找并复用已有的准点 GitHub 仓库和 Cloudflare Worker。若未找到匹配资源，用 `zhundian-valorant-aim` 创建独立项目，GitHub 仓库设为私有，生产分支用 `main`。通过 Workers Builds 连接仓库，部署命令用 `npx wrangler deploy`。保持项目配置中的 Worker 名称与 Cloudflare 里的名称一致。
3. 检查 `wa.laiborui.top` 是否空闲或已经绑定准点。确认后只给准点绑定这个精确的 Worker Custom Domain，并把绑定纳入部署配置。若发现被其他项目占用，先说明冲突，等我确认。主域名和其他子域交给各自现有项目。
4. 用正式地址验证 HTTPS、首页、页面脚本及样式加载、3 分钟测试入口和空格开始提示。能捕获鼠标时检查开始闸门与第一目标。回复正式地址、仓库、Worker 和自动部署状态，并注明任何没能验证的环节。

使用电脑上已授权的 GitHub 和 Cloudflare 会话。需要登录或授权时，打开对应页面由我完成。凭据留在对应服务的登录或密钥管理流程中。
