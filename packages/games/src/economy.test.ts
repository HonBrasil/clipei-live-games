import { describe, expect, it } from 'vitest';
import { normalizeEconomyConfig, type ChatEvent } from '@clipei/shared';
import { Economy } from './economy.ts';

const chat = (name: string, text: string, extra: Partial<ChatEvent['user']> = {}): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c',
  text,
  ts: 0,
  user: { id: `id-${name}`, login: name, displayName: name, isSub: false, isMod: false, isVip: false, isBroadcaster: false, ...extra },
});
const URL = 'https://clipei.app/loja/canal';

describe('Economy', () => {
  const cfg = normalizeEconomyConfig({ enabled: true, perMessage: 2, messageCooldownSec: 60, perWatch: 10, watchMin: 5, subMultiplier: 2 });

  it('ganha por mensagem (com espera) e por tempo assistindo, sub em dobro', () => {
    const eco = new Economy(() => null);
    eco.handle(chat('ana', 'oi'), cfg, 0, true, URL);
    eco.handle(chat('ana', 'oi de novo'), cfg, 10_000, true, URL);
    expect(eco.get('twitch:id-ana')?.c).toBe(2);
    eco.handle(chat('ana', 'oi'), cfg, 61_000, true, URL);
    expect(eco.get('twitch:id-ana')?.c).toBe(4);
    eco.present('twitch:id-bia', 'bia', true, 100_000);
    expect(eco.payWatchers(cfg, 200_000)).toBe(2);
    expect(eco.get('twitch:id-bia')?.c).toBe(20);
    expect(eco.get('twitch:id-ana')?.c).toBe(14);
    // sem live: não ganha por falar
    eco.handle(chat('cris', 'oi'), cfg, 0, false, URL);
    expect(eco.get('twitch:id-cris')).toBeNull();
  });

  it('compra, usa, tira e mostra saldo', () => {
    const eco = new Economy(() => null);
    eco.earn('twitch:id-ana', 'ana', 600, 0);
    expect(eco.handle(chat('ana', '!comprar cartola'), cfg, 1, false, URL)).toMatchObject({ equipChanged: 'twitch:id-ana' });
    expect(eco.get('twitch:id-ana')).toMatchObject({ c: 100, i: ['cartola'], e: { hat: 'cartola' } });
    expect(eco.handle(chat('ana', '!comprar Gorro de Natal'), cfg, 2, false, URL).reply).toContain('custa 400');
    expect(eco.handle(chat('ana', '!tirar chapéu'), cfg, 3, false, URL).equipChanged).toBe('twitch:id-ana');
    expect(eco.equipped('twitch:id-ana')).toBeUndefined();
    eco.handle(chat('ana', '!usar cartola'), cfg, 4, false, URL);
    expect(eco.equipped('twitch:id-ana')).toEqual({ hat: 'cartola' });
    expect(eco.handle(chat('ana', '!comprar xyz'), cfg, 20_000, false, URL).reply).toContain('não achei');
  });

  it('preço do streamer, item fora da venda, doar e mods dando moedas', () => {
    const custom = normalizeEconomyConfig({ enabled: true, items: { cartola: { price: 10 }, gato: { off: true } } });
    const eco = new Economy(() => null);
    eco.earn('twitch:id-ana', 'ana', 50, 0);
    eco.handle(chat('ana', '!comprar cartola'), custom, 1, false, URL);
    expect(eco.get('twitch:id-ana')?.c).toBe(40);
    expect(eco.handle(chat('ana', '!comprar gatinho'), custom, 20_000, false, URL).reply).toContain('não está à venda');
    eco.earn('twitch:id-bia', 'bia', 1, 0);
    expect(eco.handle(chat('ana', '!doar @bia 15'), custom, 40_000, false, URL).reply).toContain('deu 15');
    expect(eco.get('twitch:id-bia')?.c).toBe(16);
    expect(eco.handle(chat('zé', '!darmoedas @bia 100'), custom, 1, false, URL).reply).toBeUndefined();
    expect(eco.handle(chat('mod', '!darmoedas @bia 100', { isMod: true }), custom, 1, false, URL).reply).toContain('ganhou 100');
    expect(eco.top(1)[0]).toMatchObject({ name: 'bia', coins: 116 });
  });
});
