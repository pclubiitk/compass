# Campus Compass

Compass and Student Search run as **one Next.js application**. Run frontend commands from the repository root; there is no second Search dev server or worker build step.

## Local setup

Use Node.js 22+, npm, Docker Compose, and (if running Go directly) Go 1.24.4+.

1. Copy `.env.example` to `.env.local` and set your reCAPTCHA site key. Keep any existing local values when upgrading.
2. Copy `server/secret.example.yml` to `server/secret.yml` and fill it in. Create `server/.env` with the database and RabbitMQ credentials below, matching the values in `secret.yml`. These are backend secrets, not frontend environment variables.

   ```bash
   POSTGRES_USER=
   POSTGRES_PASSWORD=
   POSTGRES_DB=compass
   RABBITMQ_USER=compass
   RABBITMQ_PASS=
   ```
3. Start the backend with `docker compose up --build` from `server/`.
4. In the repository root, run:

   ```bash
   npm ci --legacy-peer-deps
   npm run dev
   ```

Open `http://localhost:3000`. If another process occupies that port, stop the old frontend or use the port printed by Next. Browser requests stay on the same origin, so no frontend URL changes are needed.

## Routes

| URL | Page |
| --- | --- |
| `/` | Compass profile, including photo upload/removal |
| `/login`, `/signup` | Authentication |
| `/forgot-password`, `/reset-password` | Password recovery |
| `/privacy-policy` | Privacy policy |
| `/students` | Student Search and PuppyLove |
| `/students/stats` | PuppyLove statistics |
| `/students/info` | Search information and cache tools |
| `/puppylove-tnc` | PuppyLove terms |
| `/maps`, `/location/[id]` | Map and location detail |
| `/noticeboard`, `/noticeboard/[id]` | Notices |
| `/admin/publishNotice` | Publish a notice |
| `/gallery`, `/flaggedimages`, `/reviewlocationreq` | Existing moderation pages |

Compatibility redirects: `/profile` → `/`, `/stats` → `/students/stats`, `/info` → `/students/info`, and `/students/puppylove-tnc` → `/puppylove-tnc`.

## Shared frontend architecture

- `app/` owns all routes; `features/students/` contains migrated Search components and workers.
- `components/ContextProvider.tsx` is the single global session/PuppyLove provider. It retains Compass admin state, Search profile visibility, and PuppyLove state. Hidden profiles remain authenticated.
- Search creates its data worker only while mounted and authenticated. PuppyLove workers are activated on demand and terminated when leaving Search or disabling the feature. Next bundles both workers.
- Search CSS is scoped to `.students-app`. Static Search assets live under `/students-static/`; the root app owns the PWA manifest and service worker.
- `.env.local` is the only frontend environment file. External links (GitHub, IITK, reCAPTCHA, map tiles) remain absolute intentionally.

## API routing

Next proxies relative browser requests to these server-only upstreams:

| Browser prefix | Environment variable | Local upstream |
| --- | --- | --- |
| `/api/auth`, `/api/profile`, `/api/user` | `AUTH_INTERNAL_URL` | `http://localhost:8080` |
| `/api/maps` | `MAPS_INTERNAL_URL` | `http://localhost:8081` |
| `/api/assets` | `ASSETS_INTERNAL_URL` | `http://localhost:8082` |
| `/api/search` | `SEARCH_INTERNAL_URL` | `http://localhost:8083` |
| `/api/puppylove` | `PUPPYLOVE_INTERNAL_URL` | `http://localhost:8084` |

The assets prefix is stripped: `/api/assets/pfp/...` reaches `/pfp/...`, and `/api/assets/assets/...` reaches `/assets/...`. Legacy `/auth/api/*` and `/students/api/*` are still proxied. Go services continue enforcing authorization.

## Production

```bash
npm run build
npm start
```

Set upstream variables **before building**: Next rewrites are generated at build time. Nginx now targets the single frontend on port 3000. Adapt certificate/log paths and hostnames in `nginx.conf` for your deployment.

For a containerized frontend, run `docker compose --env-file .env.local up --build` from the root. Docker build arguments use `host.docker.internal` for the host-published Go services. Override the upstream build arguments for other network layouts. Never put backend secrets in `NEXT_PUBLIC_*` variables or commit local environment files.

The service worker is disabled during development and does not runtime-cache personalized pages or API responses in production.

## Verification

`npm run build` type-checks and builds all merged routes. With the app running, use `node scripts/test-merged-routing.cjs` for redirect, worker, and shared-session browser checks. It uses mocked accounts and requires Playwright Firefox (`npx playwright install firefox`). Set `MERGE_TEST_BASE_URL` when using a port other than 3000.

PuppyLove's Go listener on port 8084 is started only when PuppyLove is enabled in the backend. When disabled, its stats page handles an unavailable service; enabling the season remains a backend configuration decision.
