import { describe, expect, it } from 'vitest';
import { normalizeGiveawayConfig, type ChatEvent } from '@clipei/shared';
import { GIVEAWAY_ROLL_MS, Giveaway } from './giveaway.ts';

const chat = (name: string, text: string, extra: Partial<ChatEvent['user']> = {}): ChatEvent => ({
  id: Math.random().toString(36),
  platform: 'twitch',
  channelId: 'c',
  text,
  ts: 0,
  user: { id: `id-${name}`, login: name, displayName: name, isSub: false, isMod: false, isVip: false, isBroadcaster: false, ...extra },
});

describe('Giveaway', () => {
  it('inscrição, sub com mais sorte, roleta, ganhador confirma', () => {
    const cfg = normalizeGiveawayConfig({ minutes: 1, subLuck: 3, claimSec: 30 });
    const g = new Giveaway(() => 0);
    expect(g.open('Gift card', cfg, 0)).toBeNull();
    expect(g.handle(chat('ana', '!participar'), 1, undefined)).toMatchObject({ type: 'entered', tickets: 1, first: true });
    expect(g.handle(chat('ana', '!participar'), 2, undefined)).toMatchObject({ type: 'entered', first: false });
    expect(g.handle(chat('bia', '!Participar', { isSub: true }), 3, undefined)).toMatchObject({ tickets: 3 });
    expect(g.handle(chat('dono', '!participar', { isBroadcaster: true }), 3, undefined).type).toBe('none');
    expect(g.entryCount).toBe(2);
    expect(g.ticketCount).toBe(4);
    g.update(60_001);
    expect(g.events).toContain('closed');
    expect(g.handle(chat('cris', '!participar'), 60_002, undefined).type).toBe('none');
    expect(g.draw(70_000)).toBeNull();
    expect(g.status).toBe('rolling');
    expect(g.snapshot(70_000).reel.at(-1)).toBe('ana');
    g.update(70_000 + GIVEAWAY_ROLL_MS);
    expect(g.events).toContain('revealed');
    expect(g.current).toMatchObject({ name: 'ana', claimed: null });
    expect(g.handle(chat('ana', 'eu! obrigada'), 80_000)).toMatchObject({ type: 'claimed' });
    expect(g.current?.claimed).toBe(true);
    expect(g.finish(90_000)).toMatchObject({ prize: 'Gift card', winners: ['ana'], entries: 2, tickets: 4 });
  });

  it('peso dos ingressos e novo sorteio quando o ganhador não responde', () => {
    const cfg = normalizeGiveawayConfig({ minutes: 0, subLuck: 3, claimSec: 10, winners: 2 });
    // roll 1 de 4 ingressos → cai na bia (ana tem o ingresso 0)
    const g = new Giveaway((n) => (n === 4 ? 1 : 0));
    g.open('Skin', cfg, 0);
    g.handle(chat('ana', '!participar'), 1);
    g.handle(chat('bia', '!participar', { isSub: true }), 2);
    g.draw(10);
    g.update(10 + GIVEAWAY_ROLL_MS);
    expect(g.current?.name).toBe('bia');
    g.update(10 + GIVEAWAY_ROLL_MS + 10_000);
    expect(g.events).toContain('claim-expired');
    expect(g.current?.claimed).toBe(false);
    // bia não respondeu: entra de novo no próximo sorteio, mas só a ana sobra se a bia ganhar de novo e confirmar
    g.draw(20_000);
    g.update(20_000 + GIVEAWAY_ROLL_MS);
    expect(g.missing).toBe(2);
    g.handle(chat(g.current!.name, 'aqui'), 30_000);
    expect(g.missing).toBe(1);
  });

  it('ingresso extra com moedas e limite por pessoa', () => {
    const cfg = normalizeGiveawayConfig({ minutes: 0, coinTicket: 100, maxTickets: 3, subLuck: 1 });
    const wallet: Record<string, number> = { 'twitch:id-ana': 250 };
    const spend = (k: string, v: number) => ((wallet[k] ?? 0) >= v ? ((wallet[k] -= v), true) : false);
    const g = new Giveaway(() => 0);
    g.open('Jogo', cfg, 0);
    // pede 5 extras, mas o limite é 3 ingressos: paga só 2
    expect(g.handle(chat('ana', '!participar 5'), 1, spend)).toMatchObject({ type: 'entered', tickets: 3 });
    expect(wallet['twitch:id-ana']).toBe(50);
    expect(g.handle(chat('ana', '!participar 2'), 2, spend)).toMatchObject({ type: 'entered', tickets: 3, first: false });
    expect(g.handle(chat('cris', '!participar 1'), 2, spend)).toMatchObject({ type: 'denied' });
    expect(g.handle(chat('bia', '!participar'), 3, spend)).toMatchObject({ tickets: 1 });
    const subsOnly = new Giveaway(() => 0);
    subsOnly.open('X', normalizeGiveawayConfig({ who: 'subs' }), 0);
    expect(subsOnly.handle(chat('zé', '!participar'), 1).type).toBe('denied');
  });
});
