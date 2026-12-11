# CI and production deployment

The workflow in `.github/workflows/ci-cd.yml` runs `npm ci`, the configured lint and TypeScript checks, and `npm run build` for pull requests and main-branch runs. A successful push to `main` or a manual run on `main` deploys the built release. Pull-request builds use a placeholder API key and make only the app's existing GET requests; the backend currently does not attach its `checkApiKey` middleware to these routes.

## GitHub configuration

Configure these repository variables:

| Variable | Purpose |
| --- | --- |
| `PROD_SSH_HOST` | Production server IP/host; must match the host entry in `PROD_SSH_KNOWN_HOSTS`. |
| `PROD_SSH_USER` | Dedicated non-root deployment account. |
| `PROD_SERVER_API_URL` | Backend API base URL ending in `/api/v1` (no trailing slash). Pages fetch API data while building. |
| `PROD_SITE_URL` | Public canonical frontend origin, including `https://`. |
| `PROD_SERVER_IMAGE_URL` | Public base URL used by image components; its host must be allowed by `images.remotePatterns` in `next.config.ts`. |
| `PROD_FRONTEND_HEALTH_URL` | HTTPS URL of the production frontend root (`/`). |

Configure these secrets:

| Secret | Purpose |
| --- | --- |
| `PROD_SSH_PASSWORD` | Password for the dedicated deploy account (supplied to `ssh`/`rsync` through a temporary `SSH_ASKPASS` helper on the runner, never on the command line). |
| `PROD_SSH_KNOWN_HOSTS` | Verified SSH host-key line(s), pinned out of band. |
| `PROD_API_KEY` | Backend API key for main-branch builds; never use a public `NEXT_PUBLIC_*` name for it. |

Create a GitHub environment named `production`, restrict it to `main`, and enable required reviewer approval. Configure the SSH variables/secrets there. The site and API URLs are public configuration, not credentials. The app reads `SERVER_API_URL` and `API_KEY` on the server; only `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_SERVER_IMAGE_URL` are compiled into client-visible output.

## First-time server preparation

Do not run the workflow against the current directory until it has been converted to the release layout. Back up the current code and database independently first. The workflow deploys immutable releases under `/var/www/frontend/rechelist-releases`, uses `/var/www/frontend/rechelist-shared/.env`, and expects `/var/www/frontend/rechelist` to remain the fixed Nginx-facing symlink to `releases/current`. It deliberately does not change Nginx.

1. Create a dedicated non-root SSH account with a strong, unique password (the server must allow `PasswordAuthentication` for that user). Restrict its permissions to the frontend release/shared paths and its own PM2 process. Verify the SSH host key out of band before saving it in GitHub.
2. Install Node.js 20 (at least 20.9), npm, and PM2 for that account. Ensure these commands are available in a non-interactive login shell. Configure PM2 startup for that account using the server's standard service manager.
3. Create `/var/www/frontend/rechelist-releases` and `/var/www/frontend/rechelist-shared`; place the production `.env` at `/var/www/frontend/rechelist-shared/.env` with `SERVER_API_URL` and `API_KEY`. Do not put credentials in the repository or workflow artifact.
4. Preserve the existing site as a release, then atomically point `/var/www/frontend/rechelist-releases/current` at it and `/var/www/frontend/rechelist` at `releases/current`. Confirm the site still responds through the unchanged Nginx proxy on `127.0.0.1:3001`.
5. Ensure the deploy account can write releases and reload only `RECHELIST - Next`. Do not grant root SSH access.

The repository has no PM2 ecosystem file today. The added `ecosystem.config.cjs` pins the existing process name, fixed release symlink, and existing `npm start` script (port 3001). The workflow reloads only that process; it does not restart Nginx or the host.

## Behavior and rollback

Deployments transfer a built artifact (`.next` without its cache, `public`, and package files, but not `node_modules`) into a new release, run `npm ci` there on the server (the runner-to-server link is too slow to upload `node_modules`), link the shared `.env`, atomically switch `current`, reload the named PM2 process, then check the configured public URL. There is no `rsync --delete`, no server-side build, no SQL/ZIP/log upload, and no automatic database migration. A failed health check restores the previous symlink and reloads the old release. Keep old release directories until a later release is verified; prune them manually.

If a deployment fails, inspect `pm2 status` and `pm2 logs "RECHELIST - Next" --lines 50` as the deploy account, then check the Nginx upstream and the shared environment file without printing its contents. To manually roll back, point `/var/www/frontend/rechelist-releases/current` to a previous release and run `pm2 reload "RECHELIST - Next" --update-env` (`startOrReload ... --only` does not restart this process on the server's PM2 6).

## Local and production commands

- Local development: install Node.js 20, run `npm ci`, create an ignored `.env.local` with the four build/runtime variables above, and run `npm run dev`.
- Local validation/build: `npm run lint`, `npx tsc --noEmit`, and `npm run build`. The production build needs a reachable backend because app routes fetch API data during prerender.
- Production runtime: `npm start` listens on port 3001; PM2 manages it using `ecosystem.config.cjs` with working directory `/var/www/frontend/rechelist`. The production server's `.env` must provide `SERVER_API_URL` and `API_KEY`; public URL/image values are baked into the build.

There is no frontend test script in `package.json`.
