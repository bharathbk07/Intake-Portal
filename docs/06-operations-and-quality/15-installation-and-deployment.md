# 15 — Installation and Deployment

**Last Reviewed:** 2026-12-22  
**Documentation Scope:** Local prerequisites, installation steps, dev/prod run commands, preview hosts, health checks, and deployment blockers.

> **Do Not Deploy to Production Yet:** This snapshot has an unresolved build blocker (`src/data/seedData.ts` missing) and multiple production-readiness gaps. See [Production Readiness](24-production-readiness.md).

---

## Table of Contents

- [Prerequisites](#prerequisites)
- [Local Installation](#local-installation)
- [Running in Development Mode](#running-in-development-mode)
- [Building & Running in Production Mode](#building--running-in-production-mode)
- [Known Preview Environments](#known-preview-environments)
- [Containerization & Reverse Proxy Considerations](#containerization--reverse-proxy-considerations)
- [Database Persistence & Backup Notes](#database-persistence--backup-notes)
- [Deployment Blockers Checklist](#deployment-blockers-checklist)

---

## Prerequisites

Verified in the current runtime on `2026-12-22`:

| Tool | Verified Version | Purpose |
| :--- | :--- | :--- |
| Node.js | `v22.24.0` | Runs `server.mjs` and Vite build |
| npm | Bundled with Node 22 | Installs `package.json` dependencies |
| Python 3 | `3.11.2` | Runs `backend/db_service.py` (stdlib only — no `pip` install needed) |
| SQLite | `3.40.1` | Bundled via Python `sqlite3` module |

Ensure `python3` is available on `PATH` in the runtime environment executing `server.mjs`.

---

## Local Installation

```bash
# 1. Install Node.js dependencies
npm install

# 2. Create local environment file (never commit .env)
cp .env.example .env

# 3. Restore missing src/data/seedData.ts (required before build/lint succeed!)
```

### Current Verification Status (`2026-12-22`)
- `npx tsc --noEmit` (`npm run lint`): **FAILS** with 12 `TS2307` errors (`src/data/seedData` missing).
- `npm run build` (`vite build`): Expected to fail until `src/data/seedData.ts` is restored.

---

## Running in Development Mode

Use an isolated database file so development testing does not pollute `data/veritas_nft.db`:

```bash
VERITAS_DB_PATH=/tmp/veritas_dev.db VERITAS_DEMO_MODE=true npm run dev
```

Verify the Express server started on port `3000`:

```bash
curl -s http://localhost:3000/api/health
```

In development mode, `server.mjs` mounts Vite middlewares directly on Express (no separate frontend port).

---

## Building & Running in Production Mode

Once `src/data/seedData.ts` is restored and verified:

```bash
# Type check
npm run lint

# Compile React SPA into dist/
npm run build

# Start Express serving dist/ on port 3000 (or $PORT)
NODE_ENV=production VERITAS_DEMO_MODE=false npm start
```

Available npm scripts from `package.json`:

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `dev` | `node server.mjs` | Start Express + Vite middleware dev server |
| `start` | `node server.mjs` | Start Express (serves `dist/` when `NODE_ENV=production`) |
| `build` | `vite build` | Build production SPA bundle to `dist/` |
| `preview` | `vite preview` | Preview built `dist/` static files (no backend APIs!) |
| `clean` | `rm -rf dist server.js` | Clean build outputs |
| `lint` | `tsc --noEmit` | Run TypeScript type check |

> Note: `npm run preview` runs Vite's static server only and does **not** serve `/api/*` routes.

---

## Known Preview Environments

| Environment | URL |
| :--- | :--- |
| Development Preview | `https://ais-dev-y4qc74y5wcrnbfz7gfkf6u-773977375829.asia-northeast1.run.app` |
| Shared Preview | `https://ais-pre-y4qc74y5wcrnbfz7gfkf6u-773977375829.asia-northeast1.run.app` |

---

## Containerization & Reverse Proxy Considerations

No `Dockerfile`, `docker-compose.yml`, Kubernetes manifest, or CI/CD pipeline (`.github/workflows/`) exists in this repository snapshot. When deploying behind a reverse proxy or Cloud Run:
1. Mount persistent volume storage for `VERITAS_DB_PATH` (or migrate to PostgreSQL) — ephemeral container disks lose SQLite data on redeploy!
2. Terminate TLS at the ingress/proxy and enforce HTTPS redirects.
3. Configure `app.set('trust proxy', 1)` (or exact hop count) in `server.mjs` so rate limiters identify real client IPs instead of collapsing all users onto the proxy IP.
4. Keep single replica (`max-instances: 1`) while backed by SQLite + in-memory rate limiters.

---

## Database Persistence & Backup Notes

Because SQLite runs in `WAL` mode, copying only `veritas_nft.db` while the server is running can miss uncommitted WAL frames. Use SQLite's online backup API via Python (`conn.backup(...)`) or stop the server before copying `veritas_nft.db`, `-wal`, and `-shm` together.

---

## Deployment Blockers Checklist

- [ ] Missing `src/data/seedData.ts` restored and `npm run lint && npm run build` passing.
- [ ] First-run admin claimed or `VERITAS_ADMIN_PASSCODE` configured before exposing to a network.
- [ ] `VERITAS_DEMO_MODE=false` confirmed for Dev/QA/Prod.
- [ ] Persistent volume configured for SQLite (or migrated to managed RDBMS).
- [ ] Security gaps remediated (see [Security Architecture](../04-security-and-governance/17-security-architecture.md)).
