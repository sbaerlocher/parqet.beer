import { describe, expect, it } from 'vitest';
import config from '../cloudflare.config';

// `cloudflare.config.ts` picks the bindings from the Vite mode, so a wrong
// branch ships mock OAuth URLs or points a dev server at the live KV.
//
// Forks replace the production IDs (see scripts/setup-fork.sh), so these tests
// read them from the config instead of repeating this repo's values.
const at = (mode: string | undefined) => config({ mode, isPreview: false }).worker;

const CLOUDFLARE_ID = /^[0-9a-f]{32}$/;

function productionIds(): string[] {
  const { PARQET_KV, SESSION_SECRET, PARQET_CLIENT_ID } = at('production').env;
  return [
    (PARQET_KV as { id: string }).id,
    (SESSION_SECRET as unknown as { storeId: string }).storeId,
    (PARQET_CLIENT_ID as unknown as { value: string }).value,
  ];
}

describe('cloudflare.config', () => {
  it('production carries the live bindings', () => {
    const worker = at('production');
    expect(worker.name).toBe('parqet-beer');
    expect(worker).toHaveProperty('domains', [expect.stringMatching(/\./)]);
    expect(worker.env.ENVIRONMENT).toMatchObject({ value: 'production' });
    expect(worker.env.PARQET_KV).toMatchObject({
      type: 'kv',
      id: expect.stringMatching(CLOUDFLARE_ID),
    });
    expect(worker.env.SESSION_SECRET).toMatchObject({
      storeId: expect.stringMatching(CLOUDFLARE_ID),
      secretName: 'parqet_beer_session_secret',
    });
    expect(worker.env.PARQET_CLIENT_ID).toMatchObject({ value: expect.stringMatching(/\S/) });
    expect(worker.env.PARQET_TOKEN_URL).toMatchObject({
      value: 'https://connect.parqet.com/oauth2/token',
    });
    // adapter-cloudflare refuses to build when `assets.basePath` is set.
    expect(worker).not.toHaveProperty('assets.basePath');
  });

  it('e2e points OAuth at the in-app mocks', () => {
    const worker = at('e2e');
    expect(worker.env.ENVIRONMENT).toMatchObject({ value: 'e2e' });
    expect(worker.env.PARQET_TOKEN_URL).toMatchObject({
      value: 'https://localhost:4173/__e2e__/token',
    });
    expect(worker.env).toHaveProperty('FX_API_URL.value', 'https://localhost:4173/__e2e__/fx');
  });

  it.each(['development', 'test', 'staging', undefined])('mode %s uses dummy values', (mode) => {
    const worker = at(mode);
    expect(worker.env.ENVIRONMENT).toMatchObject({ value: 'development' });
    expect(worker).not.toHaveProperty('domains');
  });

  it.each(['e2e', 'development', 'test', undefined])('mode %s carries no live IDs', (mode) => {
    const serialized = JSON.stringify(at(mode));
    for (const id of productionIds()) {
      expect(id).toBeTruthy();
      expect(serialized).not.toContain(id);
    }
  });

  it.each(['production', 'development', 'test', undefined])('mode %s keeps mocks off', (mode) => {
    expect(at(mode).env.ENVIRONMENT).not.toMatchObject({ value: 'e2e' });
  });
});
