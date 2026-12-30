// SPDX-License-Identifier: MIT
import { bindings, defineConfig } from 'cf/config';

// The worker's only deploy config. The Vite mode picks the bindings:
//
//   production  `vite build` (the default mode), deployed with
//               `pnpm build && pnpm exec cf deploy --prebuilt --mode production`
//   e2e         `vite build --mode e2e`, the Playwright build, never deployed
//   any other   no live IDs, so a fresh clone boots `pnpm dev` without a
//               Cloudflare account
//
// Forks: replace the production IDs below, see scripts/setup-fork.sh.

const base = {
  name: 'parqet-beer',
  compatibilityDate: '2026-04-07',
  compatibilityFlags: ['nodejs_compat'],
  // Workers Logs captures console.* and request metadata in the Cloudflare
  // dashboard. Sampling 10% of invocations limits exposure of request metadata
  // (PII risk) while keeping visibility for debugging. Bump temporarily when
  // investigating incidents.
  observability: { enabled: true, headSamplingRate: 0.1 },
};

const parqetUrls = {
  PARQET_AUTHORIZE_URL: bindings.text('https://connect.parqet.com/oauth2/authorize'),
  PARQET_TOKEN_URL: bindings.text('https://connect.parqet.com/oauth2/token'),
  PARQET_API_URL: bindings.text('https://connect.parqet.com'),
};

function workerFor(mode: string | undefined) {
  switch (mode) {
    case 'production':
      return {
        ...base,
        domains: ['parqet.beer'],
        env: {
          ...parqetUrls,
          ENVIRONMENT: bindings.text('production'),
          PARQET_KV: bindings.kv({ id: '6ee74480858a47d28e28ab0346298bc4' }),
          // Create the store + secret once per account via:
          //   wrangler secrets-store store create parqet-beer --remote
          //   openssl rand -base64 32 | wrangler secrets-store secret \
          //     create <store-id> --name parqet_beer_session_secret \
          //     --scopes workers --remote
          SESSION_SECRET: bindings.secretsStoreSecret({
            storeId: 'cff9e36f37b749f0adf1453dbf46f99b',
            secretName: 'parqet_beer_session_secret',
          }),
          // Public PKCE client ID, intentionally committed. There is no client
          // secret for this OAuth flow; security comes from PKCE + the
          // redirect_uri allowlist on the Parqet Developer app.
          PARQET_CLIENT_ID: bindings.text('019d6f34-2b08-7463-a950-ba854b199665'),
        },
      };

    // The OAuth URLs point back at this same worker (`src/routes/__e2e__/`), so
    // there is no second mock server to keep alive and no extra TLS cert. Those
    // routes 404 unless `ENVIRONMENT === "e2e"`, which only ever holds here.
    case 'e2e':
      return {
        ...base,
        env: {
          ENVIRONMENT: bindings.text('e2e'),
          // Placeholder: `vite preview` runs KV locally via Miniflare.
          PARQET_KV: bindings.kv({ id: 'e2e-local-placeholder' }),
          // Plain text, not a Secrets Store binding: `resolveSessionSecret`
          // takes the string branch. Deliberately committed, it only ever
          // encrypts throwaway sessions on localhost. Must stay >= 32 bytes,
          // else `deriveKey` throws (auth.ts).
          SESSION_SECRET: bindings.text('e2e-only-session-secret-not-a-real-credential'),
          PARQET_AUTHORIZE_URL: bindings.text('https://localhost:4173/__e2e__/authorize'),
          PARQET_TOKEN_URL: bindings.text('https://localhost:4173/__e2e__/token'),
          PARQET_API_URL: bindings.text('https://localhost:4173/__e2e__'),
          PARQET_CLIENT_ID: bindings.text('e2e-client-id'),
          FX_API_URL: bindings.text('https://localhost:4173/__e2e__/fx'),
        },
      };

    default:
      return {
        ...base,
        env: {
          ...parqetUrls,
          ENVIRONMENT: bindings.text('development'),
          PARQET_KV: bindings.kv({ id: 'local-dev-placeholder' }),
          // Both come from `.dev.vars`: only bindings declared as `secret()`
          // read it. Without that file they stay unset, `hooks.server.ts`
          // treats every request as anonymous and login answers 503.
          SESSION_SECRET: bindings.secret(),
          PARQET_CLIENT_ID: bindings.secret(),
        },
      };
  }
}

export default defineConfig(({ mode }) => ({ worker: workerFor(mode) }));
