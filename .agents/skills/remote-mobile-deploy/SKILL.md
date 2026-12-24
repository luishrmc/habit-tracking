---
name: remote-mobile-deploy
description: Conventions for ARM64-ready Docker Compose deployment, loopback binding with Tailscale Serve HTTPS, .env base-URL portability, and the read-only Scriptable widget API contract.
---

# Remote & Mobile Deployment (`habit-tracking`)

## 1. ARM64 Docker Portability
- Use multi-arch `python:3.12-slim` in `Dockerfile` (no amd64-only wheels or binaries).
- Configure runtime values via `.env` (documented in `.env.example`; never commit `.env`):
  - `HOST_PORT` (default `8000`)
  - `DATA_DIR` (default `${HOME}/.local/share/habit-tracking`)
  - `DB_PATH` (default `/data/habits.db`)
  - `TZ` (default `America/Sao_Paulo`)
  - `PUID` / `PGID` (defaults `1000` / `1000`)
- Always bind to loopback in `docker-compose.yml`: `127.0.0.1:${HOST_PORT:-8000}:8000`.
- Keep SQLite persisted on a host-mounted volume (`/data`), `/etc/localtime` + `/etc/timezone` mounted read-only, `restart: unless-stopped`, and a working `/api/health` healthcheck.

## 2. Tailscale Serve HTTPS (Multi-App Port Convention)
- Expose privately over Tailscale with zero open router ports, using each app's dedicated HTTPS port so siblings coexist cleanly (`8001` `bh-grocery-scout`, `8002` `prep-pilot`, `8003` `cash-compass` — do **not** assume default `:443`):
  ```bash
  tailscale serve --bg --https=8000 http://127.0.0.1:8000
  tailscale serve status
  ```
- Note: Neither same-origin Tailscale Serve browser traffic nor Scriptable's native `Request` requires CORS; `CORS_ORIGIN_REGEX` is optional defense-in-depth / dev hygiene.
- Migrating to a Raspberry Pi (ARM64) requires only copying `.env` + SQLite data directory, running `docker compose up -d --build` natively on the Pi (no `tonistiigi/binfmt` needed), and updating the Tailscale Serve / Scriptable `BASE_URL`.

## 3. Client URL & CORS Portability
- `frontend/` uses relative `/api/...` paths so desktop (`http://127.0.0.1:8000`) and Tailscale HTTPS (`https://<host>.<tailnet>.ts.net`) both work identically.
- `backend/main.py` CORS allows `localhost`, `127.0.0.1`, and optional `CORS_ORIGIN_REGEX` / `*.ts.net` origins from `.env`.
- The legacy Chrome MV3 `extension/` has been retired in favor of the Safari PWA + iPhone Scriptable widget over Tailscale.

## 4. Scriptable Widget API Contract
- Endpoint: `GET /api/widget/summary` (read-only, lightweight JSON, no auth mutation).
- Client: `mobile/scriptable/habit-widget.js` defines a single top-level `const BASE_URL = ...` constant.
