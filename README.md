# parqet.beer

![CI](https://github.com/sbaerlocher/parqet.beer/actions/workflows/pull-request.yml/badge.svg?event=pull_request)
![License](https://img.shields.io/badge/license-MIT-blue)
![Renovate](https://img.shields.io/badge/renovate-enabled-brightgreen)

A humorous web app that converts a Parqet user's portfolio value into beers,
coffees, or smoothies. **Community fun project — not an official Parqet
product.**

> _"Finally a meaningful metric."_

## Features

- 🍺 Portfolio value converted live into beer / coffee / smoothie
- 🔐 Parqet Connect OAuth 2.0 (PKCE, read-only)
- 🧪 Demo mode without login: [parqet.beer/dashboard?demo=1](https://parqet.beer/dashboard?demo=1)
- 💰 EUR / CHF / USD / GBP toggle, with daily ECB exchange rates
- 🌙 Dark mode
- 🇩🇪 🇬🇧 German / English
- 📊 Fun stats, beverage of the day, milestone badges, dividends in beer
- 📸 Shareable image export

## Tech Stack

- **Framework**: [SvelteKit](https://kit.svelte.dev) (Svelte 5, SSR on Cloudflare Workers)
- **Adapter**: `@sveltejs/adapter-cloudflare`
- **Styling**: [Tailwind CSS v4](https://tailwindcss.com)
- **Auth**: Parqet Connect OAuth 2.0 + PKCE, sessions via [jose](https://github.com/panva/jose) JWE (httpOnly cookie)
- **Storage**: Cloudflare KV (`PARQET_KV`)
- **Validation**: Zod
- **Testing**: Vitest, Playwright (E2E)

## Setup

### With DDE (recommended)

Prerequisites: [DDE](https://dde.sh), [just](https://just.systems).

```bash
# 1. Clone the repository
git clone https://github.com/sbaerlocher/parqet.beer.git
cd parqet.beer

# 2. Copy and fill in environment variables
cp .dev.vars.example .dev.vars
# Set PARQET_CLIENT_ID and SESSION_SECRET

# 3. Start the project (installs dependencies automatically)
just dev
```

Then open `https://parqet.beer.test` in your browser.

### Without DDE

Prerequisites: [Node.js](https://nodejs.org) (see `.nvmrc`), [pnpm](https://pnpm.io).

```bash
# 1. Clone the repository
git clone https://github.com/sbaerlocher/parqet.beer.git
cd parqet.beer

# 2. Install dependencies
pnpm install

# 3. Copy and fill in environment variables
cp .dev.vars.example .dev.vars
# Set PARQET_CLIENT_ID and SESSION_SECRET

# 4. Start the dev server
pnpm dev
```

Then open `http://localhost:5173` in your browser.

### Environment Variables

| Variable           | Description                                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------------------------- |
| `PARQET_CLIENT_ID` | Public OAuth client ID for PKCE from the Parqet Developer Portal                                              |
| `SESSION_SECRET`   | 32+ byte random secret for JWE session cookies; local in `.dev.vars`, production via Cloudflare Secrets Store |

Parqet Connect runs as a public client with PKCE — no client secret required.

`PARQET_CLIENT_ID` is a public PKCE client ID, not a secret. It is configured
as a variable in `cloudflare.config.ts`; replace the checked-in production
value with your own OAuth app ID when forking. In production, `SESSION_SECRET`
is provided through the Cloudflare Secrets Store binding in
`cloudflare.config.ts`; local development reads both from `.dev.vars`.

## Scripts

With DDE, use the `just` recipes — `dev` manages the containers, the rest run
inside them:

```bash
just                  # List all recipes
just dev              # Start the containers (https://parqet.beer.test)
just build            # Build for Cloudflare Workers
just check            # TypeScript + Svelte check
just test             # Vitest (unit tests)
just e2e              # Playwright (E2E tests)
just lint             # Biome lint + import order
just fmt              # Biome format write
```

Without DDE, call the pnpm scripts directly — the recipes above delegate to
the container and do not apply:

```bash
pnpm dev              # Vite dev server (localhost:5173)
pnpm build            # Build for Cloudflare Workers
pnpm preview          # Run the last build in workerd (see CONTRIBUTING.md)
pnpm check            # TypeScript + Svelte check
pnpm test             # Vitest (unit tests)
pnpm lint             # Biome lint + import order
pnpm format           # Biome format write
pnpm generate:assets  # SVG → PNG (favicon, OG image) re-render
```

## Deployment (Cloudflare Workers)

> **Fork note**: the `production` case in `cloudflare.config.ts` contains this
> repo's KV ID, Secrets Store ID, OAuth client ID, and `parqet.beer` domain.
> Replace all four with your own values. The setup script creates the KV
> namespace and prepares local development variables; it prints the remaining
> manual steps but does not patch `cloudflare.config.ts` or create the Secrets
> Store.

### Automated setup (recommended)

```bash
./scripts/setup-fork.sh
```

The script creates the production KV namespace and, if `.dev.vars` does not
already exist, generates a local `SESSION_SECRET` there. It prints the
remaining steps for your OAuth app, `cloudflare.config.ts`, Secrets Store, and
custom domain.

### Manual flow

For a step-by-step approach, see the individual commands in
[scripts/setup-fork.sh](scripts/setup-fork.sh) or
[scripts/README.md](scripts/README.md).

Then replace the **Parqet Client ID** (`PARQET_CLIENT_ID` in the `production`
case of `cloudflare.config.ts`) with your own OAuth app ID from the Parqet Developer Portal. The redirect URI
configured in your Parqet app must match your deploy domain.

Configure the Cloudflare Workers Git integration to deploy this fork when you
push to `main`:

| Setting                       | Command                                                             |
| ----------------------------- | ------------------------------------------------------------------- |
| Build command                 | `pnpm build`                                                        |
| Deploy command                | `pnpm exec cf deploy --prebuilt --mode production`                  |
| Non-production branch command | `pnpm exec cf workers versions create --prebuilt --mode production` |

The Vite mode of the build selects the bindings, and `pnpm build` defaults to
`production`. `cf` refuses to deploy a build made in another mode. Other
branches only upload a version; they do not take traffic.

You can also deploy manually:

```bash
pnpm build && pnpm exec cf deploy --prebuilt --mode production
```

## Project Structure

```text
src/
├── app.html                  # Root HTML with meta tags
├── app.css                   # Tailwind + colour scheme
├── hooks.server.ts           # Session check, rate limiting
├── lib/
│   ├── calculator.ts         # Portfolio → beverage logic
│   ├── components/           # Svelte components
│   ├── data/                 # Beverages & badges (JSON)
│   ├── demo.ts               # Demo-mode sample portfolio
│   ├── fun.ts                # Fun stats, beverage of the day
│   ├── i18n.ts               # DE/EN translations
│   ├── server/               # Server-only: auth, parqet-client, kv-cache
│   └── stores/               # Svelte stores (locale, theme)
└── routes/
    ├── +layout.svelte
    ├── +page.svelte          # Landing
    ├── +error.svelte         # 404/500
    ├── api/                  # OAuth, portfolios, performance, preferences
    ├── dashboard/            # Auth-protected (`?demo=1` renders a public demo)
    └── privacy/
tests/                        # Vitest unit & integration tests
static/                       # Favicon, OG image, etc.
```

## Data Sources

- **Beer prices**: Coop.ch, Rewe, Edeka, supermarktcheck.de — maintained in
  [src/lib/data/beer.json](src/lib/data/beer.json)
- **Coffee & smoothies**: cafe / shop prices, manually curated
- **Whisky**: Swiss retail (CHF) for Swiss malts, Whisky.de and similar German
  retailers (EUR) for imports — maintained in
  [src/lib/data/whisky.json](src/lib/data/whisky.json)
- All prices are community-curated. **Pull requests welcome!**

## Further Documentation

- [AGENTS.md](AGENTS.md) — Quick reference for contributors / tools
- [CHANGELOG.md](CHANGELOG.md) — Change history

## Community

- [CONTRIBUTING.md](CONTRIBUTING.md) — How to contribute
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) — Community guidelines
- [SECURITY.md](SECURITY.md) — Responsible vulnerability disclosure

## Legal

This project is an independent, community-driven tool and is **not affiliated**
with, endorsed by, or in any way officially connected to:

- Parqet Fintech GmbH or its subsidiaries
- any of the breweries, cafes, or beverage brands mentioned

All trademarks and product names are the property of their respective owners
and are used here for illustrative purposes only.

Not financial advice. No warranty.

## License

MIT — see [LICENSE](LICENSE).
