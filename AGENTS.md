<!-- For AI assistants. Human contributors: see CONTRIBUTING.md. -->

# parqet.beer

Humorous web app that converts a Parqet user's portfolio value into beers, coffees, or smoothies.

## Tech Stack

- **Framework**: SvelteKit (SSR on Cloudflare Workers)
- **Adapter**: `@sveltejs/adapter-cloudflare`
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`)
- **Auth**: Parqet Connect OAuth 2.0 + PKCE (public client, no client secret),
  session cookie via jose JWE (httpOnly, userId only), OAuth tokens in KV (30d TTL)
- **Storage**: Cloudflare KV (`PARQET_KV`)
- **Validation**: Zod
- **Testing**: Vitest
- **Lint + Format**: Biome (`biome.json`, Svelte via HTML full support)

## Architecture

```text
Browser (SvelteKit SPA)
  ├── Landing Page (/)
  └── Dashboard (/dashboard)
        ├── fetch /api/performance
        ├── fetch /api/portfolios
        └── Beverage Calculation (client-side)

Server (SvelteKit API Routes)
  ├── /api/auth/login      → PKCE + redirect to Parqet
  ├── /api/auth/callback   → Token exchange + session
  ├── /api/auth/logout     → Delete session
  ├── /api/portfolios      → Parqet API proxy (cached 1h)
  └── /api/performance     → Parqet API proxy (cached 15min)

Cloudflare KV
  ├── token:{userId}             → OAuth tokens (TTL 30d)
  ├── portfolios:{userId}        → Portfolio list (TTL 1h)
  ├── performance:{userId}:{ids} → Total value and dividends (TTL 15min)
  ├── refresh_lock:{userId}      → Token refresh lock (TTL 60s)
  ├── ratelimit:{bucket}:{id}:…  → Request counter, id = userId or IP (TTL 2min)
  └── fx:rates                   → ECB rates (no TTL — stale entry is the outage fallback)
```

## Conventions

- **Files**: kebab-case.ts / PascalCase.svelte
- **Functions**: camelCase
- **Constants**: UPPER_SNAKE_CASE
- **Server-only code**: `src/lib/server/` (SvelteKit enforces this automatically)
- **Components**: `src/lib/components/`
- **Beverage reference data**: `src/lib/data/{beer,coffee,smoothie,whisky}.json` —
  schema: `{name, size, price, currency, country, note?}` (`currency` is the
  reference market of the price — CHF for Swiss origin, EUR otherwise;
  `country` is the producer origin; conversion via `convert()` in
  `src/lib/fx.ts`)
- **FX**: `src/lib/fx.ts` holds the client-safe half (EUR-based `FxRates`,
  `FX_FALLBACK`, `convert()` — EUR is the pivot, so any pair works).
  `src/lib/server/fx-service.ts` fetches daily ECB rates from Frankfurter and
  caches them in KV under `fx:rates`. Display currencies (EUR/CHF/USD/GBP) are
  deliberately wider than the beverage price currencies (EUR/CHF).

## Development

This project has a `.dde/config.yml`.

### With DDE

```bash
dde project:up                            # Start container (runs pnpm install via adapter)
dde project:exec pnpm dev --host 0.0.0.0  # Dev server (already runs via docker-compose command)
dde project:exec pnpm build               # Build for CF Workers
dde project:exec pnpm preview             # Last build in workerd — requires a development build first
dde project:exec pnpm check               # TypeScript + Svelte check
dde project:exec pnpm check:watch         # svelte-check in watch mode
dde project:exec pnpm test                # Vitest
dde project:exec pnpm test:watch          # Vitest watch
dde project:exec pnpm test:e2e            # Playwright
dde project:exec pnpm lint                # Biome lint + import order (CI enforced)
dde project:exec pnpm format              # Biome format
dde project:exec pnpm generate:assets     # OG image / favicons from scripts/generate-assets.mjs
```

Dev URL: `https://parqet.beer.test` (Traefik + mkcert). Git worktrees run in
parallel under `https://<suffix>.parqet.beer.test` (`dde project:describe`
shows the URL); start them only via `dde project:up`. The OAuth redirect URI
follows the request host (`<host>/api/auth/callback`), so OAuth login on a
new dev host needs that callback registered in the Parqet Connect client.

`.dde/hooks/`: `project.up.pre` pre-creates the anonymous-volume mountpoints
(`node_modules`, `.svelte-kit`, `.pnpm-store`) as the host user so host-side
lefthook hooks don't hit EACCES; `project.down.pre` hands root-owned files in
the bind mount back to the host user. Best effort, only while the container
runs — after a crash or `docker stop`, run `dde project:up && dde project:down`.
Checkouts started before these hooks existed may already have root-owned
mountpoints; fix them once with
`docker run --rm -v "$PWD":/w alpine chown "$(id -u):$(id -g)" /w/node_modules /w/.svelte-kit /w/.pnpm-store`.

### Without DDE

Not an agent path — see `CONTRIBUTING.md` § Setup.

## Gotchas

- **Svelte 5 Runes**: `$state`, `$derived`, `$effect`, `$props` — not Svelte 4 syntax (`export let`, reactive `$:`)
- **Tailwind v4**: No `tailwind.config.js` — config via CSS (`@import "tailwindcss"` in `src/app.css`)
- **The Vite mode selects the bindings** in `cloudflare.config.ts`:
  `production` (default of `vite build`), `e2e`, anything else gets no live
  IDs. `cf deploy --prebuilt --mode production` refuses a build made in another
  mode.
- **`pnpm preview`** serves the last build with that build's mode. Run
  `pnpm exec vite build --mode development` first: a production build expects
  the Secrets Store, which is empty locally, so every request answers 500.
- **`.dev.vars` only reaches bindings declared as `bindings.secret()`.** In dev
  the adapter reads them from `process.env`, so `vite.config.ts` loads the file.
- **E2E runs against the built worker over HTTPS**, not `vite dev`:
  `pnpm test:e2e` runs `vite build --mode e2e` and then
  `vite preview --mode e2e` on port 4173, with the certificate from `.certs/`.
  Both HTTPS and the built worker are load-bearing — `hooks.server.ts` only
  runs auth logic when `PARQET_KV` _and_ `SESSION_SECRET` are bound, and the
  `__Host-` cookie prefix implies `Secure`, which browsers drop over plain
  HTTP. Consequence: each e2e run pays for a build first.
- **The OAuth mocks live in the app**, under `src/routes/__e2e__/` (authorize,
  token, user, portfolios, performance, fx). The `e2e` mode in
  `cloudflare.config.ts` points `PARQET_*_URL` and `FX_API_URL` back at them, so
  there is no second server and no extra TLS cert. Every one of those routes
  calls `assertE2e()` first and 404s unless `ENVIRONMENT === "e2e"` — a value
  only the `e2e` mode ever sets. When adding a route there, the guard call comes
  before any other statement.
- **`mkcert` is required for `pnpm test:e2e`.** `pretest:e2e` generates a
  certificate into `.certs/` (gitignored) via `scripts/e2e-certs.sh`. A
  self-signed certificate does not work: the worker calls its own token
  endpoint over that listener, and workerd rejects a certificate outside its
  trust store with no per-request opt-out — `ignoreHTTPSErrors` only ever
  covers the browser. Install with `brew install mkcert nss` /
  `apt install mkcert libnss3-tools`, then `mkcert -install` once.
- **The token exchange sends an explicit `Origin` header**
  (`parqet-client.ts`, derived from the redirect URI). SvelteKit's CSRF guard
  rejects urlencoded POSTs whose origin does not match, and a server-side
  `fetch` sends none by default. Two consequences worth knowing before
  "fixing" it: reading the body with `request.text()` instead of
  `request.formData()` does **not** help, because the guard runs in
  `respond.js` before the handler and looks only at method, content type, and
  origin; and the guard sits behind `!__SVELTEKIT_DEV__`, so it is invisible
  under `vite dev` and only appears once you run the built worker. Sending the
  real sender origin satisfies the check without weakening it — a genuinely
  cross-site POST still carries a foreign origin and is still refused.
- **Node version** is pinned in `.nvmrc`

## Environment Variables

See `.dev.vars.example` for local development. `PARQET_CLIENT_ID` is a public
PKCE client ID, not a secret; it is set as a variable in `cloudflare.config.ts`
and in `.dev.vars` locally. `SESSION_SECRET` is a secret, read from `.dev.vars`
locally and provided through the Cloudflare Secrets Store binding in
`cloudflare.config.ts` in production.

- `PARQET_CLIENT_ID` — public OAuth App Client ID
- `SESSION_SECRET` — 32+ byte secret for JWE session cookies
