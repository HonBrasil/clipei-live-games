import { describe, expect, it } from 'vitest';
import { normalizeEconomyConfig, type ChatEvent } from '@clipei/shared';
import { Economy } from './economy.ts';

const chat = (text: string): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c',
  text,
  ts: 0,
  user: { id: 'ana', login: 'ana', displayName: 'Ana', isSub: false, isMod: false, isVip: false, isBroadcaster: false },
});
const cfg = normalizeEconomyConfig({ enabled: true });

function rich() {
  const eco = new Economy(() => null);
  eco.earn('twitch:ana', 'Ana', 1000, 0);
  return eco;
}

describe('Loja única: itens da pescaria', () => {
  it('só aparecem com a pescaria ligada', () => {
    expect(Economy.catalog(cfg).some((i) => i.slot === 'pesca')).toBe(false);
    expect(Economy.catalog(cfg, { fishing: true }).map((i) => i.id)).toEqual(expect.arrayContaining(['isca-rara', 'vara-de-ouro', 'linha-turbo', 'cardume']));
  });

  it('comprar isca usa na hora, cobra e não vai para a mochila', () => {
    const eco = rich();
    const used: string[] = [];
    const r = eco.handle(chat('!comprar isca rara'), cfg, 1, false, 'URL', {
      fishing: true,
      consume: (_k, name, item) => {
        used.push(item.id);
        return { ok: true, text: `🪱 ${name} pegou a isca rara!` };
      },
    });
    expect(used).toEqual(['isca-rara']);
    expect(r.reply).toBe('🪱 Ana pegou a isca rara! (150 🪙 moedas, restam 850)');
    expect(eco.get('twitch:ana')!.c).toBe(850);
    expect(eco.get('twitch:ana')!.i).toEqual([]);
  });

  it('se não der para usar, não cobra', () => {
    const eco = rich();
    const r = eco.handle(chat('!comprar linha-turbo'), cfg, 1, false, 'URL', { fishing: true, consume: () => ({ ok: false, text: '🎣 Sua linha já está na água.' }) });
    expect(r.reply).toBe('🎣 Sua linha já está na água.');
    expect(eco.get('twitch:ana')!.c).toBe(1000);
  });

  it('com a pescaria desligada, não vende', () => {
    const eco = rich();
    const r = eco.handle(chat('!comprar cardume'), cfg, 1, false, 'URL', {});
    expect(r.reply).toMatch(/não está à venda/);
    expect(eco.get('twitch:ana')!.c).toBe(1000);
  });

  it('sem moedas suficientes, avisa quanto falta', () => {
    const eco = new Economy(() => null);
    eco.earn('twitch:ana', 'Ana', 100, 0);
    const r = eco.handle(chat('!comprar vara de ouro'), cfg, 1, false, 'URL', { fishing: true, consume: () => ({ ok: true, text: 'x' }) });
    expect(r.reply).toMatch(/Faltam 600/);
  });
});
