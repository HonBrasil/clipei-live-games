import { describe, expect, it } from 'vitest';
import type { ChatEvent, ServerMessage } from '@clipei/shared';
import { Room } from './rooms.ts';

const chat = (id: string, text: string, mod = false): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c1',
  text,
  ts: Date.now(),
  user: { id, login: id, displayName: id, isSub: false, isVip: false, isMod: mod, isBroadcaster: mod },
});

function room(tier: 'gratis' | 'essencial' | 'completo', picks: string[] = []) {
  const r = new Room('k', 'c1', 'Canal', false);
  r.access = () => ({ tier, picks });
  const toasts: string[] = [];
  r.attach({
    readyState: 1,
    send: (raw: string) => {
      const m = JSON.parse(raw) as ServerMessage;
      if (m.type === 'toast') toasts.push(m.text);
    },
    on: () => {},
  } as never);
  return { r, toasts };
}

describe('Liberação por plano', () => {
  it('Grátis: boss e pescaria sim; corrida não (avisa no chat); marca no overlay', () => {
    const { r, toasts } = room('gratis');
    expect(r.status().watermark).toBe(true);
    r.handleChat(chat('mod', '!corrida iniciar', true));
    expect(r.activeGame()).toBeNull();
    expect(toasts.some((t) => t.includes('🔒') && t.includes('Corrida'))).toBe(true);
    expect(r.can('boss')).toBe(true);
    expect(r.can('fishing')).toBe(true);
    expect(r.can('loop')).toBe(false);
  });

  it('Grátis e Essencial: maldições ficam desligadas mesmo configuradas', () => {
    const { r } = room('essencial', ['race']);
    r.updateSettings({ fishing: { enabled: true, curses: { enabled: true } } });
    expect(r.fishingCfg().curses.enabled).toBe(false);
    expect(r.status().watermark).toBe(false);
    const c = room('completo').r;
    c.updateSettings({ fishing: { enabled: true, curses: { enabled: true } } });
    expect(c.fishingCfg().curses.enabled).toBe(true);
  });

  it('Essencial: só os minigames escolhidos', () => {
    const { r } = room('essencial', ['duel']);
    expect(r.can('duel')).toBe(true);
    expect(r.can('race')).toBe(false);
    expect(r.can('expedition')).toBe(true);
  });
});
