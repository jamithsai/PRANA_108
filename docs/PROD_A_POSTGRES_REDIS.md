# Prod A — PostgreSQL + PostGIS + Redis Runbook

PRANA-108 runs seamlessly in **two modes**:
- **Dev / Free-Tier Mode** (default when `PRANA_DB_URL` is SQLite and `PRANA_REDIS_URL` is empty): zero external services required.
- **Production Scale Mode** (set `PRANA_DB_URL` + `PRANA_REDIS_URL`): SQLAlchemy connection pooling, PostGIS WGS-84 GIST spatial indexes, Alembic schema migrations, Redis atomic rate limiting, Redis Green Corridor lock persistence, and multi-worker Redis WebSocket pub/sub.

---

## 1. Environment Variables
| Variable | Example | Purpose |
| :--- | :--- | :--- |
| `PRANA_DB_URL` | `postgresql+psycopg://user:pass@host:5432/prana108` | Also accepts `postgres://` and `postgresql://` (auto-normalized). |
| `PRANA_ENABLE_POSTGIS` | `true` | Runs `CREATE EXTENSION IF NOT EXISTS postgis` + GIST geography indexes on `hospitals`, `ambulances`, `incidents`. |
| `PRANA_DB_POOL_SIZE` | `10` | Per-worker SQLAlchemy pool size (Postgres only). |
| `PRANA_DB_MAX_OVERFLOW` | `20` | Burst overflow connections per worker. |
| `PRANA_REDIS_URL` | `rediss://default:token@host:6379` | Enables shared rate limiting, Green Corridor locks (24h TTL), and WS pub/sub. |
| `PRANA_AUTH_SECRET` | *(32+ random bytes)* | Required in production; server refuses to start on default/short secrets. |
| `PRANA_ENABLE_DEMO_ACCOUNTS` | `false` | Keep `false` for public launch; disables demo user/profile seeding and `reset-demo`. |
| `PRANA_TRUSTED_PROXIES` | `10.0.0.0/8` or exact IP | Required before trusting `X-Forwarded-For` in rate limiting. |

## 2. Local Docker Stack (Postgres 16 + PostGIS + Redis 7)
Create a `.env` file in `PRANA_108/` with:
```env
POSTGRES_USER=prana
POSTGRES_PASSWORD=<strong-password>
POSTGRES_DB=prana108
PRANA_AUTH_SECRET=<32+-char-random-secret>
PRANA_ENABLE_DEMO_ACCOUNTS=false
```
Start:
```bash
docker compose up --build
```
Verify `/api/health`:
```json
{
  "status": "ok",
  "database_ok": true,
  "db_dialect": "postgresql",
  "redis_connected": true,
  "ws_pubsub_mode": "redis"
}
```

## 3. Managed Cloud Setup (Render / Neon / Upstash)
1. **PostgreSQL + PostGIS:** Provision a **Neon** or **Supabase** (PostGIS built-in) Postgres database, or Render Postgres. Copy the connection string to `PRANA_DB_URL`.
2. **Redis:** Provision an **Upstash Redis** instance (`rediss://...`) and set `PRANA_REDIS_URL`.
3. **Run Migrations:**
   ```bash
   cd backend
   alembic upgrade head
   ```
4. **Scale Workers Safely:** Run `uvicorn app.main:app --host 0.0.0.0 --port $PORT --workers 2` (or more). All workers share rate-limit windows, Green Corridor overrides, and WebSocket events (with per-socket RBAC & `hospital_id` filtering preserved on each worker).

## 4. Rollback
- Roll back schema by one revision: `alembic downgrade -1`
- If Redis experiences an outage, PRANA-108 degrades gracefully to local in-memory rate limits/locks instead of returning 500s (`GET /api/health` reports `redis_connected: false`).
