# Contributing to parqet.beer

Thanks for taking the time to contribute. parqet.beer is a small, humorous
SvelteKit app that converts a Parqet portfolio value into beers, coffees, or
smoothies. Contributions of all sizes are welcome — bug fixes, documentation,
new beverages, or larger features.

By participating in this project you agree to abide by our
[Code of Conduct](./CODE_OF_CONDUCT.md).

## Table of Contents

- [Setup](#setup)
- [Branch Naming](#branch-naming)
- [Commit Messages](#commit-messages)
- [Tests](#tests)
- [Adding a Beverage](#adding-a-beverage)
- [Developer Certificate of Origin (DCO)](#developer-certificate-of-origin-dco)
- [Pull Request Checklist](#pull-request-checklist)
- [Reporting Security Issues](#reporting-security-issues)

## Setup

### With DDE (recommended)

You will need:

- **[DDE](https://dde.sh)** — Docker-based development environment
- **[just](https://just.systems)** — task runner for the commands below

Then:

```bash
cp .dev.vars.example .dev.vars   # fill in PARQET_CLIENT_ID and SESSION_SECRET
just dev                         # https://parqet.beer.test
```

Other useful commands:

```bash
just check        # TypeScript + svelte-check
just test         # Vitest
just e2e          # Playwright
just lint         # Biome lint + import order (CI enforced)
just fmt          # Biome format write
just build        # Build for Cloudflare Workers
```

`just --list` shows every recipe. Apart from `just dev`, which manages the
containers, they run inside them via `dde project:exec`. Toolchain-only
scripts that have no recipe (`check:watch`, `test:watch`, `test:coverage`,
`test:data`, `preview`, `generate:assets`, `lint:fix`, `format:check`,
`typecheck`) stay in `package.json` and are called as
`dde project:exec pnpm <script>`.

### Without DDE

You will need:

- **Node.js** as pinned in [`.nvmrc`](./.nvmrc) (use `nvm use` or an
  equivalent version manager)
- **pnpm** (the repo is pnpm-only; do not commit `package-lock.json` or
  `yarn.lock`)

Then:

```bash
pnpm install
cp .dev.vars.example .dev.vars   # fill in PARQET_CLIENT_ID and SESSION_SECRET
pnpm dev                         # http://localhost:5173
```

The `just` recipes do not apply here — they delegate to the container, so
without DDE you call pnpm directly.

Other useful commands:

```bash
pnpm check        # TypeScript + svelte-check
pnpm test         # Vitest
pnpm test:e2e     # Playwright
pnpm lint         # Biome lint + import order (CI enforced)
pnpm format       # Biome format write
pnpm build        # Build for Cloudflare Workers
pnpm preview      # Run the last build in workerd
```

`pnpm preview` serves the last build output with that build's bindings. Build
with `pnpm exec vite build --mode development` first: a plain `pnpm build` is a
production build, whose Secrets Store secret does not exist locally, so every
request would fail.

`pnpm test:e2e` builds the app with `vite build --mode e2e` and serves it via
`vite preview`, so the suite exercises real Cloudflare bindings over HTTPS —
both are required for the OAuth flow to work at all. Expect the build to run on every invocation.

The suite additionally needs [mkcert](https://github.com/FiloSottile/mkcert):

```bash
brew install mkcert nss           # macOS
sudo apt install mkcert libnss3-tools  # Debian/Ubuntu
mkcert -install                   # once, adds the local CA to your trust store
```

`pretest:e2e` then generates `.certs/localhost.pem` automatically (gitignored,
never committed). A trusted certificate rather than a self-signed one is
load-bearing: during the token exchange the worker calls its own endpoint over
this listener, and workerd refuses certificates outside its trust store —
unlike the browser, it has no `ignoreHTTPSErrors` equivalent.

## Branch Naming

Use a short, descriptive slug under one of the following prefixes:

- `feat/` — new user-facing features
- `fix/` — bug fixes
- `docs/` — documentation-only changes
- `data/` — beverage data changes (see [Adding a Beverage](#adding-a-beverage))

Examples: `feat/multi-currency-toggle`, `fix/callback-state-mismatch`,
`docs/security-policy`, `data/add-brlo-helles`.

## Commit Messages

This project uses [Conventional Commits](https://www.conventionalcommits.org/).
Examples:

```text
feat(dashboard): add beverage category toggle
fix(auth): refresh token before proxy request
docs(contributing): clarify beverage curation rules
data(beer): add BRLO Helles 0.33l
```

Keep the subject line under ~72 characters and use the imperative mood.

## Tests

**Code changes require tests.** This is not optional.

- Unit tests live next to the code they cover (`*.test.ts`) or under
  `tests/unit/`
- Server-side logic must be covered by Vitest (`pnpm test`)
- User-facing changes should be covered by a Playwright flow (`pnpm test:e2e`)
  where practical
- Bug fixes should include a regression test that fails before the fix

Beverage data changes do not require tests, but they must still pass
`pnpm check` and `pnpm lint`.

## Adding a Beverage

Beverage reference data lives in:

- `src/lib/data/beer.json`
- `src/lib/data/coffee.json`
- `src/lib/data/smoothie.json`
- `src/lib/data/whisky.json`

Each entry follows this schema:

```json
{
  "name": "string",
  "size": "string (e.g. \"0.33l\", \"250ml\", \"12oz\")",
  "price": 0.0,
  "currency": "EUR or CHF (reference market of the price)",
  "country": "producer origin, ISO 3166-1 alpha-2 (e.g. DE, CH, GB, IE, JP)"
}
```

Entries may also carry an optional `note` (`{ "de": "…", "en": "…" }`). It is
set by maintainers; leave it out of contributions.

Each entry has **one real retail price**. `currency` names the market that
price was observed in, not the producer's country: Swiss-origin products use
CHF (Swiss retail), everything else uses EUR (German retail as the reference
market). For most beer, coffee and smoothies origin and market coincide; for
imported whisky they do not — Glenfiddich is `"country": "GB"` with a EUR
price from a German retailer. The app converts between currencies at runtime
using daily ECB rates (see `src/lib/fx.ts`).

### Curation rules

parqet.beer prefers **specialty over mass-market**. The bar is:

- **Beer**: craft breweries — independently owned, small-batch, regionally
  notable. No macro lagers (Heineken, Budweiser, Corona, Carlsberg, etc.)
- **Coffee**: third-wave roasters — single-origin or transparent blends from
  named roasters. No chain-store default drip.
- **Smoothies**: indie / cold-pressed / independent brands. No supermarket
  private label as a default choice.
- **Whisky**: craft or independent distilleries and distillery-own single
  malt / single pot still bottlings. No mass-market blends (Johnnie Walker,
  Ballantine's, Jack Daniel's, etc.)

**Max one entry per product (brand + variant).** If that product already has
an entry, replace it or discuss in an issue first — do not stack sizes or
near-identical SKUs.

### Required in the PR body

1. **Source URL** for the price and size (producer page, menu, or a reputable
   retailer).
2. **Date** you checked the price (prices drift; we want a timestamp).
3. **Craft / specialty justification** — one or two sentences on why this
   producer fits the curation rule above.
4. **Country & currency** — set `country` to the producer's origin and
   `currency` to the reference market of the price (CHF for Swiss-origin
   products, EUR otherwise).

PRs that only bump mass-market SKUs will be closed with a pointer back to this
section.

## Developer Certificate of Origin (DCO)

All commits must be signed off under the
[Developer Certificate of Origin 1.1](https://developercertificate.org/).
Add a `Signed-off-by` trailer to every commit:

```bash
git commit -s -m "feat(dashboard): add beverage category toggle"
```

That produces:

```text
Signed-off-by: Your Name <you@example.com>
```

By signing off you assert that you wrote the patch or otherwise have the right
to submit it under the project's MIT license.

## Pull Request Checklist

Before opening a PR, please confirm:

- [ ] `just lint` passes
- [ ] `just check` passes (TypeScript + svelte-check are green)
- [ ] `just test` passes, and new code has tests
- [ ] No secrets, tokens, or `.dev.vars` content committed
- [ ] Documentation updated if behavior or config changed
- [ ] Beverage data changes include source URL, date, and curation
      justification in the PR body (see [Adding a Beverage](#adding-a-beverage))
- [ ] Commits are Conventional Commits and `Signed-off-by`

## Reporting Security Issues

Please do **not** open public issues for security problems. See
[`SECURITY.md`](./SECURITY.md) for the private reporting process.
