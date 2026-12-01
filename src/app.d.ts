// SPDX-License-Identifier: MIT
declare global {
  namespace App {
    interface Locals {
      session: {
        userId: string;
        accessToken: string;
      } | null;
      locale: 'de' | 'en';
    }

    interface PageData {
      locale?: 'de' | 'en';
      authenticated?: boolean;
    }
  }

  // adapter-cloudflare 8 dropped `event.platform`; bindings come from
  // `import { env } from 'cloudflare:workers'`, typed through this interface.
  namespace Cloudflare {
    interface Env {
      PARQET_KV: KVNamespace;
      PARQET_CLIENT_ID: string;
      PARQET_AUTHORIZE_URL: string;
      PARQET_TOKEN_URL: string;
      PARQET_API_URL: string;
      // Cloudflare Secrets Store binding in prod. Local dev via `.dev.vars`
      // still provides it as a plain string, so accept both and normalise
      // through `resolveSessionSecret` in `#lib/server/auth`.
      SESSION_SECRET: string | SecretsStoreSecret;
      ENVIRONMENT: string;
      // Frankfurter base URL override; unset in prod, the e2e mock in e2e.
      FX_API_URL?: string;
    }
  }
}

export {};
