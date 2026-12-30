import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Anchored to this config file rather than `process.cwd()` so the pathspec
// below resolves against the repo root no matter where the build is invoked
// from (`vite build --config ...` from another directory would otherwise read
// an unrelated repo, or nothing at all).
const repoRoot = fileURLToPath(new URL('.', import.meta.url));

// The price files only. `src/lib/data/` also holds `badges.json`,
// `beverages.ts` and `schema.ts` — a schema tweak or badge rename must not
// bump a tag that claims the *prices* are fresh. A new category is one more
// line here.
const PRICE_DATA_FILES = [
  'src/lib/data/beer.json',
  'src/lib/data/coffee.json',
  'src/lib/data/smoothie.json',
  'src/lib/data/whisky.json',
];

function git(args: string[]): string {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
    // A remote needing credentials would otherwise prompt and hang the build
    // instead of failing into the caller's catch. The timeout is the backstop
    // for a network fetch that stalls without prompting.
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '' },
    timeout: 30_000,
  }).trim();
}

/**
 * Date of the last commit touching the beverage price data, as `YYYY-MM-DD`.
 *
 * Surfaced in the dashboard as the "Stand vom" / "As of" tag so visitors can
 * judge how current the prices are. Returns `''` when the date cannot be
 * established truthfully — `data-freshness.ts` treats that as "unknown" and
 * hides the tag entirely. A wrong-but-plausible date is worse than no tag.
 *
 * Shallow clones need care: git grafts HEAD as a parentless root commit, so a
 * pathspec-filtered `git log` diffs it against the empty tree, matches every
 * tracked file and returns HEAD's date regardless of what HEAD touched. Since
 * `actions/checkout` and the Cloudflare Workers Git integration both clone
 * with depth 1, taking that at face value would stamp the *deploy* date on
 * every deploy. So on a shallow clone we unshallow first (~1s for this repo's
 * history) and only report a date once the repo can answer honestly.
 *
 * A partial `--deepen` is deliberately not used: if the last price change
 * falls outside the deepened window the graft simply moves, and the query
 * returns a wrong-but-plausible date instead of an obvious failure.
 */
function dataUpdatedAt(): string {
  try {
    if (git(['rev-parse', '--is-shallow-repository']) !== 'false') {
      try {
        git(['fetch', '--quiet', '--unshallow']);
      } catch {
        // Offline or no remote (tarball build, detached CI cache). Fall
        // through to the check below, which then reports "unknown".
      }
      // Still grafted — any date we could produce here would be HEAD's, not
      // the data's.
      if (git(['rev-parse', '--is-shallow-repository']) !== 'false') return '';
    }

    return git(['log', '-1', '--format=%cs', '--', ...PRICE_DATA_FILES]);
  } catch {
    return '';
  }
}

/**
 * TLS for the e2e preview server, from the mkcert certificate that
 * `scripts/e2e-certs.sh` writes. A missing file must fail loudly: without
 * HTTPS the browser drops every `__Host-` cookie and the suite fails with
 * misleading login errors.
 */
function e2eHttps() {
  const cert = `${repoRoot}.certs/localhost.pem`;
  const key = `${repoRoot}.certs/localhost-key.pem`;
  if (!existsSync(cert) || !existsSync(key)) {
    throw new Error('Run ./scripts/e2e-certs.sh first (pretest:e2e)');
  }
  return { cert: readFileSync(cert), key: readFileSync(key) };
}

export default defineConfig(({ command, mode, isPreview }) => {
  // In dev the adapter resolves bindings from `process.env` only and never
  // reads `.dev.vars` itself (`vite preview` does).
  const devVars = `${repoRoot}.dev.vars`;
  if (command === 'serve' && !isPreview && existsSync(devVars)) process.loadEnvFile(devVars);

  return {
    plugins: [
      tailwindcss(),
      sveltekit({
        preprocess: vitePreprocess(),
        adapter: adapter(),
        files: {
          errorTemplate: 'src/error.html',
        },
        // SvelteKit computes SHA-256 hashes for every inline <script>/<style> it
        // emits (hydration bootstrap + the theme-detection script in `app.html`)
        // and injects a `<meta http-equiv="Content-Security-Policy">` tag per
        // rendered page. This is the only practical way to cover SvelteKit's
        // build-hashed hydration script whose content changes every deploy.
        //
        // `frame-ancestors` can't live in a meta CSP (spec); it stays in the
        // HTTP-header CSP applied by `src/lib/server/security-headers.ts`.
        csp: {
          mode: 'hash',
          directives: {
            'default-src': ['self'],
            'script-src': ['self'],
            'style-src': ['self', 'unsafe-inline', 'https://fonts.googleapis.com'],
            'img-src': ['self', 'data:', 'https:'],
            'font-src': ['self', 'data:', 'https://fonts.gstatic.com'],
            'connect-src': ['self', 'https://connect.parqet.com'],
            'base-uri': ['self'],
            'form-action': ['self', 'https://connect.parqet.com'],
            'upgrade-insecure-requests': true,
          },
        },
      }),
    ],
    define: {
      __DATA_UPDATED_AT__: JSON.stringify(dataUpdatedAt()),
    },
    server: {
      // Leading dot also allows dde worktree hosts (`<suffix>.parqet.beer.test`).
      allowedHosts: ['.parqet.beer.test'],
    },
    ...(isPreview && mode === 'e2e' ? { preview: { https: e2eHttps() } } : {}),
  };
});
