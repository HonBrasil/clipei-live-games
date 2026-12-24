import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * Sobe o store de verdade contra um Supabase de mentira (fetch trocado),
 * para conferir a migração dos tokens: texto puro → cifrado → texto puro.
 */
const tokens = (n: string) => ({ accessToken: `acesso-${n}`, refreshToken: `renova-${n}`, expiresAt: 1, scopes: [] });

function fakeDb(rows: Record<string, unknown>) {
  const db = new Map(Object.entries(rows).map(([k, v]) => [k, JSON.stringify(v)]));
  const writes: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') {
      const all = [...db].sort(([a], [b]) => a.localeCompare(b)).map(([key, json]) => ({ key, value: JSON.parse(json) }));
      const like = /key=like\.([^&]+)/.exec(url)?.[1];
      const prefix = like ? decodeURIComponent(like).replace(/\*$/, '') : '';
      return new Response(JSON.stringify(all.filter((r) => r.key.startsWith(prefix))));
    }
    if (method === 'POST') {
      for (const r of JSON.parse(String(init!.body)) as { key: string; value: unknown }[]) {
        db.set(r.key, JSON.stringify(r.value));
        writes.push(r.key);
      }
      return new Response(null, { status: 201 });
    }
    return new Response(null, { status: 204 });
  });
  return { db, writes };
}

async function boot(env: Record<string, string>) {
  vi.resetModules();
  for (const k of ['TOKEN_KEY', 'TOKEN_KEY_OLD', 'TOKEN_PLAINTEXT']) delete process.env[k];
  Object.assign(process.env, { SUPABASE_URL: 'https://banco.exemplo', SUPABASE_SECRET_KEY: 'sb_secret_teste', ...env });
  const mod = await import('./store.ts');
  await mod.initStore();
  await mod.flushStore();
  return mod;
}

const KEY = 'chave-de-teste-com-mais-de-32-caracteres-0001';

afterEach(() => {
  vi.unstubAllGlobals();
  for (const k of ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'TOKEN_KEY', 'TOKEN_KEY_OLD', 'TOKEN_PLAINTEXT']) delete process.env[k];
});

describe('migração dos tokens no banco', () => {
  const seed = () => ({
    'channel:111': { id: '111', login: 'canal', displayName: 'Canal', overlayKey: 'k1', connectedAt: 1, tokens: tokens('tw'), kick: { userId: '9', name: 'c', slug: 'c', tokens: tokens('kick') } },
    'channel:kick:5': { id: 'kick:5', login: 'outro', displayName: 'Outro', overlayKey: 'k2', connectedAt: 1, kick: { userId: '5', name: 'o', slug: 'outro', tokens: tokens('k5') } },
    bot: { id: '1', login: 'bot', displayName: 'Bot', tokens: tokens('bot') },
    'wallet:111': { v: 1, users: {} },
  });

  it('sem TOKEN_KEY nada muda no banco', async () => {
    const { writes } = fakeDb(seed());
    const { store } = await boot({});
    expect(writes).toEqual([]);
    expect(store.getChannel('111')?.tokens?.accessToken).toBe('acesso-tw');
  });

  it('com TOKEN_KEY regrava as contas e o bot cifrados, e só eles', async () => {
    const { db, writes } = fakeDb(seed());
    const first = await boot({ TOKEN_KEY: KEY });
    expect(writes.sort()).toEqual(['bot', 'channel:111', 'channel:kick:5']);
    const stored = [...db.values()].join('\n');
    expect(stored).not.toContain('acesso-');
    expect(stored).not.toContain('renova-');
    // na memória os tokens seguem normais
    expect(first.store.getChannel('111')?.tokens?.refreshToken).toBe('renova-tw');
    expect(first.store.getChannel('111')?.kick?.tokens.accessToken).toBe('acesso-kick');
    expect(first.store.getBot()?.tokens.accessToken).toBe('acesso-bot');

    // reinício: lê cifrado, não regrava nada
    writes.length = 0;
    const second = await boot({ TOKEN_KEY: KEY });
    expect(writes).toEqual([]);
    expect(second.store.getChannel('kick:5')?.kick?.tokens.refreshToken).toBe('renova-k5');

    // token renovado: a linha volta ao banco cifrada
    second.store.updateChannelTokens('111', tokens('novo'));
    await second.flushStore();
    expect(writes).toEqual(['channel:111']);
    expect(db.get('channel:111')).not.toContain('acesso-novo');

    // sem a chave o servidor se recusa a subir (a Railway mantém a versão anterior no ar)
    await expect(boot({})).rejects.toThrow(/TOKEN_KEY não foi definida/);
    await expect(boot({ TOKEN_KEY: 'outra-chave-com-mais-de-32-caracteres-9999' })).rejects.toThrow(/channel:111|bot/);

    // desfazer: TOKEN_PLAINTEXT=true devolve tudo ao texto puro
    writes.length = 0;
    const undone = await boot({ TOKEN_KEY: KEY, TOKEN_PLAINTEXT: 'true' });
    expect(writes.sort()).toEqual(['bot', 'channel:111', 'channel:kick:5']);
    expect(JSON.parse(db.get('channel:111')!).tokens.accessToken).toBe('acesso-novo');
    expect(undone.store.getBot()?.tokens.accessToken).toBe('acesso-bot');
  });

  it('troca de chave: abre com a antiga e regrava com a nova', async () => {
    const { db, writes } = fakeDb(seed());
    await boot({ TOKEN_KEY: KEY });
    writes.length = 0;
    const NEW = 'chave-nova-com-mais-de-32-caracteres-0002!!';
    await boot({ TOKEN_KEY: NEW, TOKEN_KEY_OLD: KEY });
    expect(writes.sort()).toEqual(['bot', 'channel:111', 'channel:kick:5']);
    const after = await boot({ TOKEN_KEY: NEW });
    expect(after.store.getChannel('111')?.tokens?.accessToken).toBe('acesso-tw');
    expect([...db.values()].join('\n')).not.toContain('acesso-');
  });
});
