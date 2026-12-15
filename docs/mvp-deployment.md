# DripForge read-only dashboard deployment

This installs the single-admin dashboard, not the coding agent. It can list assigned GitHub issues and read GitHub checks for saved jobs. A successful observed check does not establish that every required check passed. This deployment does not run repository code, send applications, create pull requests or retry CI.

1. Copy `.env.example` to `.env` (mode 0600). Use a random admin token of at least 24 characters and the least-privileged GitHub credential that supports the read endpoints and only the intended repositories. Do not add a model key.
2. Run `docker compose -f deploy/compose.yml up -d --build`.
3. Check `curl -fsS http://127.0.0.1:4118/health`. It must report `workerEnabled: false`. Open the dashboard at the same address; if accessing from another device, use a private HTTPS reverse proxy with access controls. Do not expose port 4118 directly to the internet.
4. Enter the admin token in the dashboard and refresh assigned issues. The admin token is not written to browser storage.

The API image contains no Docker client and runs as an unprivileged user. Compose provides no Docker socket, clears model credentials, sets the coding-worker switch to disabled even if present in `.env`, and mounts a dedicated state volume for the dashboard. The new volume does not import old prototype job records automatically. Keep any old volume unchanged if you need those records.

The prototype source is still present for development. Do not run it on a shared host. A separately isolated execution service with no raw credentials, an authorization boundary, and an audited end-to-end test are required before enabling automated changes.

## Vercel

The GitHub-connected Vercel project uses `vercel.json` to deploy the dashboard and a read-only function. There is no job store or worker on Vercel. Configure `ADMIN_TOKEN` (at least 24 random characters) and a scoped, read-only `GITHUB_TOKEN` in Vercel Production Environment Variables as secrets, then redeploy. Before both are configured, the site reports that GitHub access is unavailable. It never fetches GitHub data without the admin token, and never forwards non-GET commands.
