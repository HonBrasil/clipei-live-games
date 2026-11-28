import { describe, expect, it } from 'vitest';
import { normalizeAvatarsConfig, type ChatEvent } from '@clipei/shared';
import { AvatarRoster, type AvatarSave } from './avatars.ts';

const chat = (name: string, text: string, extra: Partial<ChatEvent['user']> = {}): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c',
  text,
  ts: 0,
  user: { id: `id-${name}`, login: name, displayName: name, isSub: false, isMod: false, isVip: false, isBroadcaster: false, ...extra },
});

describe('AvatarRoster', () => {
  const cfg = normalizeAvatarsConfig({ enabled: true });

  it('quem fala vira avatar com balão; comandos não aparecem no balão', () => {
    const r = new AvatarRoster(() => null);
    expect(r.handle(chat('ana', 'oi gente'), cfg, 1)).toMatchObject({ a: { name: 'ana', variant: 0, cls: null }, text: 'oi gente' });
    expect(r.handle(chat('ana', '!atk'), cfg, 2)?.text).toBeUndefined();
    expect(r.list.size).toBe(1);
  });

  it('bloqueia bots e respeita "só subs" e "só quem entrar"', () => {
    const r = new AvatarRoster(() => null);
    expect(r.handle(chat('nightbot', 'bem-vindo'), cfg, 1)).toBeNull();
    expect(r.handle(chat('meubot', 'oi'), cfg, 1, ['meubot'])).toBeNull();
    const subs = normalizeAvatarsConfig({ who: 'subs' });
    expect(r.handle(chat('bia', 'oi'), subs, 1)).toBeNull();
    expect(r.handle(chat('cris', 'oi', { isSub: true }), subs, 1)).not.toBeNull();
    const join = normalizeAvatarsConfig({ who: 'join' });
    expect(r.handle(chat('dan', 'oi'), join, 1)).toBeNull();
    expect(r.handle(chat('dan', '!entrar'), join, 2)).not.toBeNull();
    expect(r.handle(chat('dan', 'agora sim'), join, 3)?.text).toBe('agora sim');
    expect(r.handle(chat('dan', '!sair'), join, 4)?.action).toBe('leave');
    expect(r.handle(chat('dan', 'voltei?'), join, 5)).toBeNull();
  });

  it('!trocar e !avatar <classe> ficam salvos', () => {
    let saved: AvatarSave = {};
    const r = new AvatarRoster(() => null, (s) => (saved = { ...s }));
    expect(r.handle(chat('eva', '!trocar'), cfg, 1)).toMatchObject({ action: 'jump', a: { variant: 1 } });
    expect(r.handle(chat('eva', '!avatar Magos'), cfg, 5000)).toMatchObject({ action: 'jump', a: { cls: 'mago' } });
    expect(r.handle(chat('eva', '!avatar xyz'), cfg, 9000)?.reply).toContain('!avatar mago');
    expect(saved['twitch:id-eva']).toEqual({ v: 1, c: 'mago' });
    const again = new AvatarRoster(() => saved);
    expect(again.handle(chat('eva', 'oi'), cfg, 1)?.a).toMatchObject({ variant: 1, cls: 'mago' });
  });

  it('pular tem espera e quem some sai da lista', () => {
    const r = new AvatarRoster(() => null);
    expect(r.handle(chat('fe', '!pular'), cfg, 0)?.action).toBe('jump');
    expect(r.handle(chat('fe', '!pular'), cfg, 1000)?.action).toBeUndefined();
    expect(r.handle(chat('fe', '!dançar'), cfg, 3000)?.action).toBe('dance');
    expect(r.prune(cfg, 3000 + cfg.idleMin * 60_000 + 1)).toEqual(['twitch:id-fe']);
    expect(r.list.size).toBe(0);
  });
});
