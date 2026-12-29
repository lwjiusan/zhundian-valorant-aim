# 准点口令部署配置

新开测试由 Worker 创建区段计划。未验证的浏览器需要四位口令。每周日北京时间 12:00 换码，每期有效 7 天。2026 年 12 月 27 日发出的口令延长至 2027 年 1 月 3 日北京时间 12:00。旧验证凭据过期时重新输入当期口令即可。续测和历史报告仍在本地。

## Cloudflare 设置

在现有准点 Worker 设置下列运行时变量和密钥。请先配置这些值，再发布含口令功能的版本。

| 名称 | 值 |
| --- | --- |
| PASSCODE_SECRET | 独立生成的随机密钥，至少 32 字符 |
| PASSCODE_ADMIN_KEY | 另一条独立生成的随机密钥，至少 32 字符 |
| PASSCODE_EMAIL_TO | 你已在 Cloudflare 验证的 QQ 收件地址 |
| PASSCODE_EMAIL_FROM | 已在 Cloudflare Email Sending 开通的域名下的发件地址 |

在邮箱中完成 Cloudflare 的收件地址验证。Cloudflare 的发件域配置见 [Email Service 文档](https://developers.cloudflare.com/email-service/)。管理入口是 /passcode-admin，使用 PASSCODE_ADMIN_KEY 查看当前和下一期口令。管理密钥只输在管理页，勿发群。

每周日北京时间 12:00 尝试发送口令邮件，未成功时于 12:10、12:30 再尝试。Cloudflare 接受当期邮件后跳过本期的后续发送。换码时间独立于邮件，邮件延迟时可从管理页复制口令。

## 本地检查

使用 node test.cjs 和 node --test test-access.mjs。将测试用的变量写入 Git 已忽略的 .dev.vars 后，通过 npx wrangler dev 启动本地服务。页面需要由 Worker 提供，直接打开 HTML 文件无法解锁新测试。
