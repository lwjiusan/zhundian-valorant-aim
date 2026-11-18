---
name: publish-cloudflare-site
description: Safely publish a local website or web app by creating or updating a private GitHub repository, deploying or reusing a Cloudflare Worker, connecting Cloudflare Workers Builds for automatic deployment, and optionally binding a custom domain. Use when the user asks to upload a project to GitHub and deploy it to Cloudflare, publish a new site, enable one-click deployment, or update an existing GitHub-to-Cloudflare deployment.
---

# Publish Cloudflare Site

Turn a project folder into a repeatable GitHub-to-Cloudflare deployment. Default to a private GitHub repository, existing Cloudflare resources, and the smallest required Cloudflare architecture.

## Safety rules

- Never print, commit, or expose tokens, passwords, invitation codes, private keys, `.env*`, `.dev.vars`, Wrangler logs, database exports, or personal photos not intended as public site assets.
- Scan tracked and untracked files for likely secrets before the first push. Improve `.gitignore` first, then rescan. Stop before pushing if a likely secret remains.
- Default a new GitHub repository to private. Make it public only when the user explicitly requests that.
- List and reuse matching Workers, D1 databases, R2 buckets, KV namespaces, domains, and GitHub repositories before creating anything. Make reruns idempotent.
- Never delete, replace, rename, or recreate production resources unless the user explicitly requests it and the exact impact is stated.
- Preserve existing runtime secrets and bindings. Do not place runtime secrets in GitHub.
- Pause for the user at authentication, billing, DNS nameserver, GitHub App authorization, or other provider confirmation screens. Never request passwords, one-time codes, card data, or full tokens in chat.

## Workflow

### 1. Inspect and classify

1. Confirm the project root from the active workspace. Ask only if multiple plausible roots exist.
2. Inspect `package.json`, lockfiles, framework configuration, Wrangler configuration, existing Git metadata, and deployment scripts.
3. Determine whether the project is:
   - static assets only;
   - a Worker with static assets;
   - a full-stack Worker requiring D1, R2, KV, Queues, or other bindings.
4. Infer a DNS-safe project and Worker name from the project when none is supplied. Ask before changing an established name.
5. Run the project's existing tests, type checks, and production build. Fix deployment-blocking issues within scope and report unrelated failures.

### 2. Prepare GitHub safely

1. Verify Git is available and check repository status without discarding user changes.
2. Ensure `.gitignore` excludes dependencies, build caches, local databases, local environment files, logs, credentials, and provider state that should not be shared.
3. Scan file names and contents for credentials and high-risk personal material. Inspect staged files before every first push.
4. Verify GitHub authentication. If it is missing, start the official browser/device login flow and pause for the user.
5. Create or reuse a private repository matching the project name, set the production branch to `main`, commit with a clear message, and push without force.

### 3. Prepare Cloudflare

1. Verify Cloudflare authentication without displaying credential values.
2. Read the existing Wrangler configuration before generating or changing one.
3. Keep the Wrangler `name` identical to the existing Worker name when connecting Workers Builds.
4. For a new project, create only the resources proven necessary by the application. Do not add D1 or R2 merely because another project used them.
5. For existing resources, verify binding names and identifiers and reuse them. Run migrations only against the intended database and only after reviewing them.
6. Store runtime secrets through Cloudflare secret management. Never commit them or expose their values in logs.
7. Deploy once with the project's validated production command and verify that the Worker is healthy before adding automation.

### 4. Enable automatic deployment

1. Connect the existing Worker to the GitHub repository using Cloudflare Workers Builds.
2. Use `main` as the production branch unless the project already uses another production branch.
3. Derive the build command from the project's package scripts. Use `npx wrangler deploy` as the default deploy command when compatible with the project.
4. Keep build-only variables separate from runtime variables and secrets.
5. If Cloudflare requires GitHub App authorization, open the official authorization page and pause for the user.
6. Trigger a build with a harmless commit only when needed, then verify the build deployed to the same Worker rather than creating a duplicate.

### 5. Connect a domain when requested

1. Prefer a Cloudflare Worker Custom Domain when the Worker is the application's origin.
2. If the requested domain is already active in the same Cloudflare account, bind the exact root domain or subdomain requested and let Cloudflare create DNS and TLS automatically.
3. If nameservers are not yet on Cloudflare, explain the registrar/DNS distinction and pause before the user changes them.
4. Do not transfer domain ownership or registration unless explicitly requested.
5. Do not overwrite existing DNS, mail, or verification records without reviewing their purpose and obtaining confirmation.

### 6. Verify and hand off

1. Test the production URL, a representative API endpoint, and important static assets.
2. For stateful apps, perform a reversible read/write smoke test for each required service without exposing user data.
3. Confirm that GitHub is private, the production branch is connected, automatic builds are enabled, and the custom domain retains valid HTTPS.
4. Report the repository, Worker, bindings, production branch, build/deploy commands, URL, and any remaining manual step. Never include secret values.

## Expected user experience

After initial GitHub and Cloudflare authorization, accept short requests such as:

- “把这个新网站一键上传并部署到 Cloudflare。”
- “把修改推送到 GitHub，并自动更新线上网站。”
- “复用现有 Worker 和数据库重新部署，不要创建重复资源。”

Ask only for decisions that materially change cost, privacy, domain routing, or production data.
