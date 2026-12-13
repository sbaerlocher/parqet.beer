// SPDX-License-Identifier: MIT

import { env } from 'cloudflare:workers';
import { error, json } from '@sveltejs/kit';
import { z } from 'zod';
import { type Currency, FX_FALLBACK, SUPPORTED_CURRENCIES } from '#lib/fx';
import { clearSessionCookie, clearUserKv } from '#lib/server/auth';
import { getRates } from '#lib/server/fx-service';
import { getCached } from '#lib/server/kv-cache';
import { getPerformance, getPortfolios, ParqetAuthError } from '#lib/server/parqet-client';
import type { RequestHandler } from './$types';

// Parqet portfolio IDs are short opaque strings; cap to avoid abuse.
const PortfolioIdSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/);
const PortfolioIdListSchema = z.array(PortfolioIdSchema).max(50);

export const GET: RequestHandler = async ({ locals, url, cookies }) => {
  if (!locals.session) error(401, 'Unauthorized');

  const { userId, accessToken } = locals.session;

  const rawIds = url.searchParams.getAll('portfolioId');
  const parsedIds = PortfolioIdListSchema.safeParse(rawIds);
  if (!parsedIds.success) {
    error(400, 'Invalid portfolioId parameter');
  }
  const portfolioIds = parsedIds.data;

  if (portfolioIds.length === 0) {
    return json({ totalValue: 0, dividends: 0, currency: 'EUR', rates: FX_FALLBACK });
  }

  try {
    // Get portfolios to determine currency. FX rates are independent of the
    // Parqet call, so fetch both at once rather than serialising them.
    const [allPortfolios, rates] = await Promise.all([
      getCached(env.PARQET_KV, `portfolios:${userId}`, 3600, () =>
        getPortfolios(env.PARQET_API_URL, accessToken)
      ),
      getRates(env),
    ]);

    const selectedPortfolios = (allPortfolios ?? []).filter((p) => portfolioIds.includes(p.id));

    // Mixed-currency selections fall back to the first portfolio's currency.
    // The dashboard shows a banner when that happens; `getPerformance` then
    // normalises every holding into that single currency via
    // `holdingValueInCurrency`, so the total stays consistent.
    // Holdings are valued via `convert`, which only knows SUPPORTED_CURRENCIES.
    // Any other portfolio currency falls back to EUR — the currency Parqet
    // stores securities in — instead of mislabelling EUR numbers.
    const rawCurrency = selectedPortfolios[0]?.currency ?? 'EUR';
    const currency = (SUPPORTED_CURRENCIES as readonly string[]).includes(rawCurrency)
      ? (rawCurrency as Currency)
      : 'EUR';
    if (currency !== rawCurrency) {
      console.warn('[performance] Unsupported portfolio currency, valuing in EUR:', rawCurrency);
    }

    // Cache key includes selected portfolio IDs
    const cacheKey = `performance:${userId}:${portfolioIds.sort().join(',')}`;

    const performance = await getCached(
      env.PARQET_KV,
      cacheKey,
      900, // 15min
      // Rates are cached with the valuation they produced, so the client
      // converts with the same numbers the server valued with.
      async () => {
        const result = await getPerformance(
          env.PARQET_API_URL,
          accessToken,
          portfolioIds,
          currency,
          rates
        );
        return result && { ...result, rates };
      }
    );

    // Rates travel with the payload so the client can switch display currency
    // without a round-trip — and so client display and server valuation are
    // demonstrably computed from the same numbers.
    return json({
      totalValue: performance?.totalValue ?? 0,
      dividends: performance?.dividends ?? 0,
      currency,
      rates: performance?.rates ?? rates,
    });
  } catch (e) {
    if (e instanceof ParqetAuthError) {
      // Parqet rejected the token — the user revoked the integration (or the
      // grant was administratively removed). Drop all cached per-user data,
      // clear the session cookie, and tell the browser to re-authenticate.
      await clearUserKv(env.PARQET_KV, userId);
      clearSessionCookie(cookies);
      error(401, 'Parqet session ended — please reconnect');
    }
    throw e;
  }
};
